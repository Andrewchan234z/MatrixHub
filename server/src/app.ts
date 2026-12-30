import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import type { WebSocket } from 'ws';
import type {
  AppConfig,
  CivArchivePlatform,
  CivitaiModelResult,
  CivitaiModelVersion,
  GenericDownloadRequest,
  ModelCategory,
  PromptReviseRequest,
  StudioParams,
  StudioPreset,
  SystemStatus,
} from '@matrixhub/shared';
import {
  ConfigStore,
  WORKSPACE_ROOT,
  getLanUrls,
  isValidStabilityMatrixDir,
  listInstalledPackages,
} from './config.js';
import { AuthManager, isLocalhostIp } from './auth.js';
import { ModelLibrary } from './scanner/models.js';
import { GalleryScanner } from './scanner/gallery.js';
import { LibraryWatcher } from './scanner/watcher.js';
import { TagIndex } from './scanner/tags.js';
import { getOrCreateThumbnail } from './scanner/thumbnails.js';
import { ComfyUIAdapter } from './backends/comfyui.js';
import { ForgeAdapter } from './backends/forge.js';
import { MockAdapter } from './backends/mock.js';
import { JobManager } from './queue/jobManager.js';
import { WorkflowPresetStore } from './store/workflowsAndPresets.js';
import { readGpuStats } from './system/gpuStats.js';
import { ModelDownloadManager, searchCivitaiModels } from './browser/civitai.js';
import { getCivArchiveModelDetails, searchCivArchive } from './browser/civarchive.js';
import { getHuggingFaceRepoFiles, searchHuggingFaceModels } from './browser/huggingface.js';
import { searchOpenModelDb } from './browser/openmodeldb.js';
import { detectLocalLlm, revisePrompt } from './llm/promptReviser.js';

export interface MatrixHubRuntime {
  app: FastifyInstance;
  configStore: ConfigStore;
  auth: AuthManager;
  models: ModelLibrary;
  gallery: GalleryScanner;
  jobs: JobManager;
  store: WorkflowPresetStore;
}

export async function createServer(): Promise<MatrixHubRuntime> {
  const configStore = new ConfigStore();
  const auth = new AuthManager(configStore);
  const models = new ModelLibrary();
  const gallery = new GalleryScanner();
  const tags = new TagIndex();
  const store = new WorkflowPresetStore();

  const initialDir = configStore.get().stabilityMatrixDataDir;
  models.refresh(initialDir);
  gallery.refresh(initialDir);
  tags.refresh(initialDir);

  const comfyAdapter = new ComfyUIAdapter(
    () => configStore.get().backends.comfyui.url,
    () => configStore.get().stabilityMatrixDataDir
  );
  const forgeAdapter = new ForgeAdapter(() => configStore.get().backends.forge.url);
  const mockAdapter = new MockAdapter();

  const jobs = new JobManager(
    {
      comfyui: comfyAdapter,
      forge: forgeAdapter,
      mock: mockAdapter,
    },
    () => configStore.get().activeBackend,
    (id) => store.getWorkflow(id),
    () => {
      gallery.refresh(configStore.get().stabilityMatrixDataDir);
    }
  );

  const app = Fastify({
    logger: false,
    bodyLimit: 32 * 1024 * 1024, // Support img2img / ControlNet base64 uploads
  });

  await app.register(cors, { origin: true, credentials: true });
  await app.register(multipart);
  await app.register(websocket);

  const wsClients = new Set<WebSocket>();
  const broadcast = (event: unknown) => {
    const payload = JSON.stringify(event);
    for (const client of wsClients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  };
  jobs.subscribe(broadcast);

  const watcher = new LibraryWatcher({
    onModelsChanged: () => {
      models.refresh(configStore.get().stabilityMatrixDataDir);
      void forgeAdapter.refreshModelLists().catch(() => {});
      broadcast({ type: 'models:updated', counts: models.getCounts() });
      void buildSystemStatus().then((status) => broadcast({ type: 'system:status', status }));
    },
    onGalleryChanged: () => {
      gallery.refresh(configStore.get().stabilityMatrixDataDir);
      broadcast({ type: 'gallery:updated', count: gallery.count() });
    },
  });
  watcher.watch(initialDir);
  app.addHook('onClose', async () => {
    watcher.close();
  });

  const downloadManager = new ModelDownloadManager(() => {
    models.refresh(configStore.get().stabilityMatrixDataDir);
    void forgeAdapter.refreshModelLists().catch(() => {});
    broadcast({ type: 'models:updated', counts: models.getCounts() });
    void buildSystemStatus().then((status) => broadcast({ type: 'system:status', status }));
  });
  downloadManager.subscribe((download) => {
    broadcast({ type: 'download:updated', download });
  });

  async function buildSystemStatus(): Promise<SystemStatus> {
    const cfg = configStore.get();
    const { backend, healths } = await jobs.resolveBackend(cfg.activeBackend);
    const comfyHealth = healths.find((h) => h.type === 'comfyui');
    const gpu = await readGpuStats(comfyHealth?.online ? cfg.backends.comfyui.url : undefined);

    return {
      activeBackend: backend.type,
      preferredBackend: cfg.activeBackend,
      backends: healths,
      gpu,
      stabilityMatrixDataDir: cfg.stabilityMatrixDataDir,
      stabilityMatrixDetected: isValidStabilityMatrixDir(cfg.stabilityMatrixDataDir),
      installedPackages: listInstalledPackages(cfg.stabilityMatrixDataDir),
      modelCounts: models.getCounts(),
      galleryCount: gallery.count(),
      lanUrls: getLanUrls(cfg.port),
      port: cfg.port,
      publicBaseUrl: cfg.remote.publicBaseUrl || undefined,
    };
  }

  // Auth guard for /api/* and /media/*
  app.addHook('onRequest', async (req, reply) => {
    const urlPath = req.url.split('?')[0];
    const isProtected = urlPath.startsWith('/api/') || urlPath.startsWith('/media/');
    if (!isProtected) return;

    const publicApi =
      urlPath === '/api/health' ||
      urlPath === '/api/auth/status' ||
      urlPath === '/api/auth/pair';
    if (publicApi) return;

    if (!auth.isAuthorized(req)) {
      return reply.code(401).send({ error: 'Pairing required', code: 'PAIRING_REQUIRED' });
    }
  });

  // ---- Health & Auth ----
  app.get('/api/health', async () => ({
    ok: true,
    service: 'matrixhub',
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/auth/status', async (req) => {
    const cfg = configStore.get();
    const isLocal = isLocalhostIp(req.ip) && !req.headers['x-forwarded-for'];
    return {
      authorized: auth.isAuthorized(req),
      isLocalhost: isLocal,
      requirePairingOnLan: cfg.auth.requirePairingOnLan,
      defaultLanguage: cfg.defaultLanguage,
    };
  });

  app.post<{ Body: { pin?: string; pairCode?: string; deviceName?: string } }>(
    '/api/auth/pair',
    async (req, reply) => {
      const result = auth.pair({
        pin: req.body?.pin,
        pairCode: req.body?.pairCode,
        deviceName: req.body?.deviceName,
        ip: req.ip,
      });
      if (!result) {
        return reply.code(401).send({ error: 'Invalid PIN or pairing link' });
      }
      return result;
    }
  );

  app.get('/api/auth/pairing-info', async () => {
    const qrDataUrl = await auth.getPairingQrDataUrl();
    const cfg = configStore.get();
    return {
      pin: auth.getPin(),
      pairingUrl: auth.getPairingUrl(),
      lanUrls: getLanUrls(cfg.port),
      qrDataUrl,
      devices: auth.listDevices(),
    };
  });

  app.post('/api/auth/rotate-pin', async () => {
    auth.rotatePairing();
    const qrDataUrl = await auth.getPairingQrDataUrl();
    return {
      pin: auth.getPin(),
      pairingUrl: auth.getPairingUrl(),
      qrDataUrl,
    };
  });

  app.delete<{ Params: { id: string } }>('/api/auth/devices/:id', async (req) => ({
    ok: auth.revokeDevice(req.params.id),
  }));

  // ---- System & Config ----
  app.get('/api/system/status', async () => buildSystemStatus());

  app.get('/api/system/config', async () => configStore.get());

  app.patch<{ Body: Partial<AppConfig> }>('/api/system/config', async (req) => {
    const updated = configStore.update(req.body || {});
    models.refresh(updated.stabilityMatrixDataDir);
    gallery.refresh(updated.stabilityMatrixDataDir);
    tags.refresh(updated.stabilityMatrixDataDir);
    watcher.watch(updated.stabilityMatrixDataDir);
    broadcast({ type: 'models:updated', counts: models.getCounts() });
    return {
      config: updated,
      status: await buildSystemStatus(),
    };
  });

  app.post('/api/system/rescan', async () => {
    const dir = configStore.get().stabilityMatrixDataDir;
    models.refresh(dir);
    gallery.refresh(dir);
    tags.refresh(dir);
    return {
      ok: true,
      status: await buildSystemStatus(),
    };
  });

  // ---- Danbooru / e621 Tag Autocomplete ----
  app.get<{ Querystring: { q?: string; limit?: string } }>('/api/tags', async (req) => {
    const q = req.query.q || '';
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 14));
    return {
      tags: tags.search(q, limit),
      meta: tags.getInfo(),
    };
  });

  // ---- Models ----
  app.get<{ Querystring: { category?: ModelCategory; search?: string; baseModel?: string } }>(
    '/api/models',
    async (req) => ({
      models: models.list({
        category: req.query.category,
        search: req.query.search,
        baseModel: req.query.baseModel,
      }),
      isDemoCatalog: models.isUsingDemoCatalog(),
      counts: models.getCounts(),
    })
  );

  app.post<{ Params: { id: string } }>('/api/models/:id/favorite', async (req) => ({
    id: req.params.id,
    favorite: models.toggleFavorite(req.params.id),
  }));

  app.get<{ Params: { id: string } }>('/media/model-preview/:id', async (req, reply) => {
    const previewPath = models.getPreviewPath(req.params.id);
    if (!previewPath || !fs.existsSync(previewPath)) {
      return reply.code(404).send({ error: 'Preview not found' });
    }
    const ext = path.extname(previewPath).toLowerCase();
    const mime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
    reply.header('Cache-Control', 'public, max-age=3600');
    reply.type(mime);
    return fs.createReadStream(previewPath);
  });

  // ---- Civitai Model Browser & Stability Matrix Downloader ----
  app.get<{
    Querystring: {
      query?: string;
      type?: string;
      baseModel?: string;
      sort?: 'Most Downloaded' | 'Highest Rated' | 'Newest';
      nsfw?: string;
      limit?: string;
      cursor?: string;
    };
  }>('/api/browser/civitai', async (req, reply) => {
    try {
      const cfg = configStore.get();
      const result = await searchCivitaiModels({
        query: req.query.query,
        type: req.query.type,
        baseModel: req.query.baseModel,
        sort: req.query.sort,
        nsfw: req.query.nsfw === 'true',
        limit: Number(req.query.limit) || 20,
        cursor: req.query.cursor,
        apiKey: cfg.civitai?.apiKey,
      });
      return result;
    } catch (err) {
      return reply
        .code(502)
        .send({ error: err instanceof Error ? err.message : 'Civitai request failed' });
    }
  });

  app.get('/api/browser/downloads', async () => ({
    downloads: downloadManager.list(),
  }));

  app.post<{ Body: { model: CivitaiModelResult; version: CivitaiModelVersion } }>(
    '/api/browser/download',
    async (req, reply) => {
      if (!req.body?.model || !req.body?.version?.downloadUrl) {
        return reply.code(400).send({ error: 'model and version with downloadUrl required' });
      }
      const cfg = configStore.get();
      const task = downloadManager.startDownload(
        req.body.model,
        req.body.version,
        cfg.stabilityMatrixDataDir,
        cfg.civitai?.apiKey
      );
      return { download: task };
    }
  );

  app.post<{ Params: { id: string } }>('/api/browser/downloads/:id/cancel', async (req) => ({
    ok: downloadManager.cancel(req.params.id),
  }));

  // ---- CivArchive (Multi-platform including TensorArt) ----
  app.get<{
    Querystring: {
      q?: string;
      platform?: CivArchivePlatform;
      sort?: 'newest' | 'oldest' | 'top' | 'relevance' | 'deleted_newest' | 'deleted_oldest';
      rating?: 'all' | 'explicit' | 'safe';
      platformStatus?: 'all' | 'available' | 'deleted';
      kind?: 'all' | 'version' | 'user' | 'file' | 'model' | 'article';
      period?: 'week' | 'month' | 'quarter' | 'half' | 'year' | 'all';
      type?: string;
      baseModel?: string;
      page?: string;
    };
  }>('/api/browser/civarchive', async (req, reply) => {
    try {
      return await searchCivArchive({
        query: req.query.q,
        platform: req.query.platform,
        sort: req.query.sort,
        rating: req.query.rating,
        platformStatus: req.query.platformStatus,
        kind: req.query.kind,
        period: req.query.period,
        type: req.query.type,
        baseModel: req.query.baseModel,
        page: req.query.page ? Number(req.query.page) : 1,
      });
    } catch (err) {
      return reply
        .code(502)
        .send({ error: err instanceof Error ? err.message : 'CivArchive request failed' });
    }
  });

  app.get<{ Querystring: { url?: string } }>('/api/browser/civarchive/details', async (req, reply) => {
    if (!req.query.url || !req.query.url.trim()) {
      return reply.code(400).send({ error: 'url query parameter is required' });
    }
    try {
      return await getCivArchiveModelDetails(req.query.url);
    } catch (err) {
      return reply
        .code(502)
        .send({ error: err instanceof Error ? err.message : 'CivArchive detail request failed' });
    }
  });

  // ---- Hugging Face Hub ----
  app.get<{
    Querystring: {
      q?: string;
      filter?: string;
      sort?: 'downloads' | 'likes' | 'lastModified';
      limit?: string;
    };
  }>('/api/browser/huggingface', async (req, reply) => {
    try {
      const cfg = configStore.get();
      return await searchHuggingFaceModels({
        query: req.query.q,
        filter: req.query.filter,
        sort: req.query.sort,
        limit: req.query.limit ? Number(req.query.limit) : 24,
        hfToken: cfg.huggingface?.token,
      });
    } catch (err) {
      return reply
        .code(502)
        .send({ error: err instanceof Error ? err.message : 'Hugging Face request failed' });
    }
  });

  app.get<{ Querystring: { repoId?: string } }>('/api/browser/huggingface/files', async (req, reply) => {
    if (!req.query.repoId || !req.query.repoId.trim()) {
      return reply.code(400).send({ error: 'repoId query parameter is required' });
    }
    try {
      const cfg = configStore.get();
      return await getHuggingFaceRepoFiles(req.query.repoId, cfg.huggingface?.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hugging Face repo files request failed';
      return reply.code(msg.includes('Invalid Hugging Face') ? 400 : 502).send({ error: msg });
    }
  });

  // ---- OpenModelDB (Upscalers) ----
  app.get<{
    Querystring: {
      q?: string;
      scale?: string;
      arch?: string;
      page?: string;
      limit?: string;
    };
  }>('/api/browser/openmodeldb', async (req, reply) => {
    try {
      return await searchOpenModelDb({
        query: req.query.q,
        scale: req.query.scale,
        arch: req.query.arch,
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 24,
      });
    } catch (err) {
      return reply
        .code(502)
        .send({ error: err instanceof Error ? err.message : 'OpenModelDB request failed' });
    }
  });

  // ---- Generic Multi-Platform / Direct URL Download ----
  app.post<{ Body: GenericDownloadRequest }>('/api/browser/download-generic', async (req, reply) => {
    const body = req.body;
    if (!body?.downloadUrl || !body?.modelName || !body?.targetFolder) {
      return reply
        .code(400)
        .send({ error: 'downloadUrl, modelName, and targetFolder are required' });
    }
    try {
      const cfg = configStore.get();
      const task = downloadManager.startGenericDownload(body, cfg.stabilityMatrixDataDir, {
        civitaiApiKey: cfg.civitai?.apiKey,
        hfToken: cfg.huggingface?.token,
      });
      return { download: task };
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : 'Invalid download request' });
    }
  });

  // ---- Local LLM & Dynamic Prompt Revise Machine ----
  app.get('/api/llm/status', async () => detectLocalLlm(configStore.get()));

  app.post<{ Body: PromptReviseRequest }>('/api/prompt/revise', async (req) =>
    revisePrompt(req.body, configStore.get(), tags)
  );

  // ---- Gallery ----
  app.get<{
    Querystring: {
      search?: string;
      favorites?: string;
      source?: string;
      sort?: 'newest' | 'oldest' | 'size_desc' | 'name_asc' | 'random';
      seed?: string;
      offset?: string;
      limit?: string;
    };
  }>('/api/gallery', async (req) => {
    const offset = req.query.offset ? Number(req.query.offset) : 0;
    const limit = req.query.limit ? Number(req.query.limit) : 0;
    const seed = req.query.seed ? Number(req.query.seed) : undefined;
    return gallery.list({
      search: req.query.search,
      favoritesOnly: req.query.favorites === 'true',
      source: req.query.source,
      sort: req.query.sort,
      seed: seed && Number.isFinite(seed) ? seed : undefined,
      offset: Number.isFinite(offset) ? offset : 0,
      limit: Number.isFinite(limit) ? limit : 0,
    });
  });

  app.get<{ Params: { id: string } }>('/api/gallery/:id', async (req, reply) => {
    const item = gallery.getItemWithMetadata(req.params.id);
    if (!item) return reply.code(404).send({ error: 'Image not found' });
    return { item };
  });

  app.get<{ Params: { id: string } }>('/media/gallery-thumb/:id', async (req, reply) => {
    let filePath = gallery.getFilePath(req.params.id);
    if (!filePath) {
      gallery.refresh(configStore.get().stabilityMatrixDataDir);
      filePath = gallery.getFilePath(req.params.id);
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return reply.code(404).send({ error: 'Image not found' });
    }
    const thumbPath = await getOrCreateThumbnail(req.params.id, filePath);
    reply.header('Cache-Control', 'public, max-age=604800, immutable');
    if (thumbPath && fs.existsSync(thumbPath)) {
      reply.type('image/webp');
      return fs.createReadStream(thumbPath);
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
    reply.type(mime);
    return fs.createReadStream(filePath);
  });

  app.post<{ Params: { id: string } }>('/api/gallery/:id/favorite', async (req) => ({
    id: req.params.id,
    favorite: gallery.toggleFavorite(req.params.id),
  }));

  app.post<{ Body: { ids: string[]; favorite: boolean } }>(
    '/api/gallery/batch-favorite',
    async (req, reply) => {
      if (!Array.isArray(req.body?.ids)) {
        return reply.code(400).send({ error: 'ids array required' });
      }
      const updated = gallery.batchSetFavorite(req.body.ids, Boolean(req.body.favorite));
      return { ok: true, updated };
    }
  );

  app.post<{ Body: { ids: string[] } }>('/api/gallery/batch-delete', async (req, reply) => {
    if (!Array.isArray(req.body?.ids)) {
      return reply.code(400).send({ error: 'ids array required' });
    }
    const deleted = gallery.batchDelete(req.body.ids);
    return { ok: true, deleted };
  });

  app.delete<{ Params: { id: string } }>('/api/gallery/:id', async (req, reply) => {
    const ok = gallery.deleteItem(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Image not found' });
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/media/gallery/:id', async (req, reply) => {
    let filePath = gallery.getFilePath(req.params.id);
    if (!filePath) {
      gallery.refresh(configStore.get().stabilityMatrixDataDir);
      filePath = gallery.getFilePath(req.params.id);
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return reply.code(404).send({ error: 'Image not found' });
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
    reply.header('Cache-Control', 'public, max-age=86400');
    reply.type(mime);
    return fs.createReadStream(filePath);
  });

  // ---- Jobs ----
  app.get('/api/jobs', async () => ({ jobs: jobs.list() }));

  app.post<{ Body: StudioParams }>('/api/jobs', async (req) => {
    const job = await jobs.enqueue(req.body);
    return { job };
  });

  app.post<{ Params: { id: string } }>('/api/jobs/:id/cancel', async (req) => ({
    ok: await jobs.cancel(req.params.id),
  }));

  app.delete<{ Params: { id: string } }>('/api/jobs/:id', async (req) => ({
    ok: jobs.delete(req.params.id),
  }));

  // ---- Workflows & Presets ----
  app.get('/api/workflows', async () => ({ workflows: store.listWorkflows() }));

  app.post<{
    Body: { name: string; description?: string; tags?: string[]; graph: Record<string, unknown> };
  }>('/api/workflows', async (req, reply) => {
    if (!req.body?.graph || typeof req.body.graph !== 'object') {
      return reply.code(400).send({ error: 'Valid ComfyUI API workflow JSON object is required' });
    }
    const workflow = store.saveWorkflow(req.body);
    return { workflow };
  });

  app.delete<{ Params: { id: string } }>('/api/workflows/:id', async (req) => ({
    ok: store.deleteWorkflow(req.params.id),
  }));

  app.get('/api/presets', async () => ({ presets: store.listPresets() }));

  app.post<{ Body: { name: string; description?: string; params: StudioPreset['params'] } }>(
    '/api/presets',
    async (req) => ({
      preset: store.savePreset(req.body),
    })
  );

  app.delete<{ Params: { id: string } }>('/api/presets/:id', async (req) => ({
    ok: store.deletePreset(req.params.id),
  }));

  // ---- WebSocket Live Stream ----
  app.get('/ws', { websocket: true }, (socket, req) => {
    if (!auth.isAuthorized(req)) {
      socket.close(4001, 'Unauthorized');
      return;
    }
    wsClients.add(socket);
    void buildSystemStatus().then((status) => {
      if (socket.readyState === 1) {
        socket.send(JSON.stringify({ type: 'system:status', status }));
      }
    });
    socket.on('close', () => {
      wsClients.delete(socket);
    });
  });

  // ---- Serve Built PWA Frontend (if web/dist exists) ----
  const webDistDir = path.join(WORKSPACE_ROOT, 'web', 'dist');
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    });

    app.setNotFoundHandler((req, reply) => {
      const cleanUrl = req.url.split('?')[0];
      if (
        cleanUrl.startsWith('/api/') ||
        cleanUrl.startsWith('/media/') ||
        cleanUrl.startsWith('/assets/') ||
        /\.[a-z0-9]{2,6}$/i.test(cleanUrl)
      ) {
        return reply.code(404).send({ error: 'Not found' });
      }
      reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
      return reply.sendFile('index.html');
    });
  }

  return { app, configStore, auth, models, gallery, jobs, store };
}

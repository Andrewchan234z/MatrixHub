import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type {
  CivitaiModelResult,
  CivitaiModelVersion,
  DownloadTargetFolder,
  GenericDownloadRequest,
  ModelCategory,
  ModelDownloadTask,
} from '@matrixhub/shared';
import { STATE_DIR } from '../config.js';

export function mapTargetFolderToCategory(folder: DownloadTargetFolder): ModelCategory {
  switch (folder) {
    case 'StableDiffusion':
      return 'checkpoint';
    case 'DiffusionModels':
      return 'diffusion_model';
    case 'Lora':
      return 'lora';
    case 'VAE':
    case 'TextEncoders':
      return 'vae';
    case 'ControlNet':
      return 'controlnet';
    case 'Embeddings':
      return 'embedding';
    case 'ESRGAN':
      return 'upscaler';
    default:
      return 'lora';
  }
}

export function normalizeDirectDownloadUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid download URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// download URLs are supported');
  }
  // Convert Hugging Face web blob links to direct resolve links
  const host = parsed.hostname.toLowerCase();
  if (host === 'huggingface.co' || host === 'www.huggingface.co') {
    const blobMatch = parsed.pathname.match(/^\/([^/]+\/[^/]+)\/blob\/(.+)$/);
    if (blobMatch) {
      parsed.pathname = `/${blobMatch[1]}/resolve/${blobMatch[2]}`;
    }
  }
  return parsed.toString();
}

export function mapCivitaiTypeToFolder(
  type: string,
  baseModel?: string
): { folder: DownloadTargetFolder; category: ModelCategory } {
  const t = (type || '').toLowerCase();
  const bm = (baseModel || '').toLowerCase();

  if (t === 'checkpoint') {
    if (bm.includes('anima')) {
      return { folder: 'DiffusionModels', category: 'diffusion_model' };
    }
    return { folder: 'StableDiffusion', category: 'checkpoint' };
  }
  if (t === 'lora' || t === 'locon' || t === 'dora') {
    return { folder: 'Lora', category: 'lora' };
  }
  if (t === 'vae') {
    return { folder: 'VAE', category: 'vae' };
  }
  if (t === 'textualinversion') {
    return { folder: 'Embeddings', category: 'embedding' };
  }
  if (t === 'controlnet') {
    return { folder: 'ControlNet', category: 'controlnet' };
  }
  if (t === 'upscaler') {
    return { folder: 'ESRGAN', category: 'upscaler' };
  }
  return { folder: 'Lora', category: 'lora' };
}

export function buildCmInfoJson(
  model: CivitaiModelResult,
  version: CivitaiModelVersion,
  previewPath?: string
): Record<string, unknown> {
  return {
    ModelId: model.id,
    ModelName: model.name,
    ModelDescription: model.description || '',
    Nsfw: Boolean(model.nsfw),
    Tags: model.tags || [],
    ModelType: model.type,
    VersionId: version.id,
    VersionName: version.name,
    VersionDescription: '',
    AuthorUsername: model.creator || 'Civitai',
    BaseModel: version.baseModel,
    RemoteFileName: version.fileName,
    FileMetadata: {
      fp: null,
      size: null,
      format: path.extname(version.fileName).replace('.', '') || 'SafeTensor',
    },
    ImportedAt: new Date().toISOString(),
    Hashes: version.sha256 ? { SHA256: version.sha256 } : {},
    TrainedWords: version.trainedWords || [],
    Stats: {
      favoriteCount: 0,
      commentCount: 0,
      thumbsUpCount: model.stats?.thumbsUpCount || 0,
      downloadCount: model.stats?.downloadCount || 0,
      ratingCount: 0,
      rating: 0,
    },
    UserTitle: null,
    ThumbnailImageUrl: previewPath || null,
    InferenceDefaults: null,
    Source: 0,
    SourceUrl: `https://civitai.com/models/${model.id}?modelVersionId=${version.id}`,
  };
}

function sanitizeFileName(name: string): string {
  const cleaned = path.basename(name || 'model.safetensors').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return cleaned || 'model.safetensors';
}

export interface CivitaiSearchParams {
  query?: string;
  type?: string;
  baseModel?: string;
  sort?: 'Most Downloaded' | 'Highest Rated' | 'Newest';
  nsfw?: boolean;
  limit?: number;
  cursor?: string;
  apiKey?: string;
}

export async function searchCivitaiModels(params: CivitaiSearchParams): Promise<{
  items: CivitaiModelResult[];
  nextCursor?: string;
}> {
  const url = new URL('https://civitai.com/api/v1/models');
  const limit = Math.min(40, Math.max(1, params.limit || 20));
  url.searchParams.set('limit', String(limit));

  const hasQuery = Boolean(params.query && params.query.trim());
  if (hasQuery) {
    url.searchParams.set('query', params.query!.trim());
  }
  if (params.type && params.type !== 'All') {
    url.searchParams.set('types', params.type);
  }
  if (params.baseModel && params.baseModel !== 'All') {
    url.searchParams.set('baseModels', params.baseModel);
  }
  if (params.sort) {
    url.searchParams.set('sort', params.sort);
  }
  url.searchParams.set('nsfw', params.nsfw ? 'true' : 'false');

  // IMPORTANT: Civitai returns 400 when `page` is combined with `query`; use `cursor` only.
  if (params.cursor) {
    url.searchParams.set('cursor', params.cursor);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'MatrixHub/1.2',
  };
  if (params.apiKey && params.apiKey.trim()) {
    headers.Authorization = `Bearer ${params.apiKey.trim()}`;
  }

  const res = await fetch(url.toString(), {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Civitai API error (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
  }

  const json = (await res.json()) as {
    items?: Array<Record<string, unknown>>;
    metadata?: { nextCursor?: string };
  };

  const items: CivitaiModelResult[] = [];
  for (const raw of json.items || []) {
    const rawVersions = Array.isArray(raw.modelVersions)
      ? (raw.modelVersions as Array<Record<string, unknown>>)
      : [];

    const versions: CivitaiModelVersion[] = [];
    for (const rv of rawVersions.slice(0, 6)) {
      const files = Array.isArray(rv.files) ? (rv.files as Array<Record<string, unknown>>) : [];
      const primaryFile =
        files.find((f) => f.primary === true) ||
        files.find((f) => String(f.name || '').toLowerCase().endsWith('.safetensors')) ||
        files[0];
      if (!primaryFile || !primaryFile.downloadUrl) continue;

      const images = Array.isArray(rv.images) ? (rv.images as Array<Record<string, unknown>>) : [];
      const previewImg = images.find((im) => im.type === 'image') || images[0];
      const hashes = (primaryFile.hashes || {}) as Record<string, unknown>;

      versions.push({
        id: Number(rv.id),
        name: String(rv.name || 'Default'),
        baseModel: String(rv.baseModel || 'Unknown'),
        trainedWords: Array.isArray(rv.trainedWords)
          ? rv.trainedWords.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          : [],
        downloadUrl: String(primaryFile.downloadUrl || rv.downloadUrl),
        fileName: sanitizeFileName(String(primaryFile.name || `model_${rv.id}.safetensors`)),
        sizeKb: Number(primaryFile.sizeKB || 0),
        sha256: typeof hashes.SHA256 === 'string' ? hashes.SHA256 : undefined,
        previewUrl: typeof previewImg?.url === 'string' ? previewImg.url : null,
      });
    }

    if (versions.length === 0) continue;

    const creatorObj = (raw.creator || {}) as Record<string, unknown>;
    const statsObj = (raw.stats || {}) as Record<string, unknown>;
    const descHtml = typeof raw.description === 'string' ? raw.description : '';
    const descText = descHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 480);

    items.push({
      id: Number(raw.id),
      name: String(raw.name || 'Untitled Model'),
      type: String(raw.type || 'LORA'),
      description: descText,
      nsfw: Boolean(raw.nsfw),
      tags: Array.isArray(raw.tags)
        ? raw.tags.filter((t): t is string => typeof t === 'string').slice(0, 12)
        : [],
      creator: String(creatorObj.username || 'Civitai'),
      stats: {
        downloadCount: Number(statsObj.downloadCount || 0),
        thumbsUpCount: Number(statsObj.thumbsUpCount || 0),
      },
      versions,
    });
  }

  return {
    items,
    nextCursor: json.metadata?.nextCursor,
  };
}

export class ModelDownloadManager {
  private tasks: ModelDownloadTask[] = [];
  private aborters = new Map<string, AbortController>();
  private listeners = new Set<(task: ModelDownloadTask) => void>();

  constructor(private readonly onCompleted?: () => void) {}

  subscribe(fn: (task: ModelDownloadTask) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(task: ModelDownloadTask): void {
    const snapshot = { ...task };
    for (const fn of this.listeners) {
      try {
        fn(snapshot);
      } catch {
        // Ignore individual listener errors
      }
    }
  }

  list(): ModelDownloadTask[] {
    return this.tasks.map((t) => ({ ...t }));
  }

  startDownload(
    model: CivitaiModelResult,
    version: CivitaiModelVersion,
    dataDir: string,
    apiKey?: string
  ): ModelDownloadTask {
    const { folder, category } = mapCivitaiTypeToFolder(model.type, version.baseModel);
    const rootDir = dataDir ? path.join(dataDir, 'Models', folder) : path.join(STATE_DIR, 'downloads', folder);
    fs.mkdirSync(rootDir, { recursive: true });

    const fileName = sanitizeFileName(version.fileName);
    const targetPath = path.join(rootDir, fileName);

    const task: ModelDownloadTask = {
      id: crypto.randomUUID(),
      modelId: model.id,
      versionId: version.id,
      source: 'civitai',
      sourceKey: version.downloadUrl,
      targetFolder: folder,
      modelName: model.name,
      versionName: version.name,
      category,
      baseModel: version.baseModel,
      fileName,
      targetPath,
      status: 'downloading',
      downloadedBytes: 0,
      totalBytes: Math.round((version.sizeKb || 0) * 1024),
      progress: 0,
    };

    this.tasks.unshift(task);
    if (this.tasks.length > 20) {
      this.tasks = this.tasks.slice(0, 20);
    }
    this.emit(task);

    const abortController = new AbortController();
    this.aborters.set(task.id, abortController);

    void this.runDownload(task, model, version, targetPath, apiKey, abortController.signal);
    return { ...task };
  }

  startGenericDownload(
    req: GenericDownloadRequest,
    dataDir: string,
    tokens?: { civitaiApiKey?: string; hfToken?: string }
  ): ModelDownloadTask {
    const normalizedUrl = normalizeDirectDownloadUrl(req.downloadUrl);
    const parsedUrl = new URL(normalizedUrl);
    const urlBase = decodeURIComponent(path.basename(parsedUrl.pathname || '') || '');
    const initialFileName = sanitizeFileName(
      req.fileName && req.fileName.trim()
        ? req.fileName.trim()
        : urlBase && urlBase.includes('.')
          ? urlBase
          : 'model.safetensors'
    );

    const folder: DownloadTargetFolder = req.targetFolder || 'Lora';
    const category = mapTargetFolderToCategory(folder);
    const rootDir = dataDir
      ? path.join(dataDir, 'Models', folder)
      : path.join(STATE_DIR, 'downloads', folder);
    fs.mkdirSync(rootDir, { recursive: true });
    const targetPath = path.join(rootDir, initialFileName);

    const numericModelId = Number(req.externalModelId);
    const numericVersionId = Number(req.externalVersionId);

    const task: ModelDownloadTask = {
      id: crypto.randomUUID(),
      modelId: Number.isFinite(numericModelId) ? numericModelId : 0,
      versionId: Number.isFinite(numericVersionId) ? numericVersionId : 0,
      source: req.source,
      sourceKey: normalizedUrl,
      targetFolder: folder,
      modelName: (req.modelName || initialFileName).trim(),
      versionName: (req.versionName || req.source).trim(),
      category,
      baseModel: req.baseModel || 'Unknown',
      fileName: initialFileName,
      targetPath,
      status: 'downloading',
      downloadedBytes: 0,
      totalBytes: req.sizeBytes && req.sizeBytes > 0 ? Math.round(req.sizeBytes) : 0,
      progress: 0,
    };

    this.tasks.unshift(task);
    if (this.tasks.length > 20) {
      this.tasks = this.tasks.slice(0, 20);
    }
    this.emit(task);

    const abortController = new AbortController();
    this.aborters.set(task.id, abortController);

    void this.runGenericDownload(
      task,
      req,
      normalizedUrl,
      rootDir,
      !req.fileName || !req.fileName.trim(),
      tokens || {},
      abortController.signal
    );
    return { ...task };
  }

  private async runGenericDownload(
    task: ModelDownloadTask,
    req: GenericDownloadRequest,
    normalizedUrl: string,
    rootDir: string,
    allowHeaderFileName: boolean,
    tokens: { civitaiApiKey?: string; hfToken?: string },
    signal: AbortSignal
  ): Promise<void> {
    let targetPath = task.targetPath;
    let partPath = `${targetPath}.part`;
    try {
      const dlUrl = new URL(normalizedUrl);
      const host = dlUrl.hostname.toLowerCase();
      const headers: Record<string, string> = {
        'User-Agent': 'MatrixHub/1.2',
      };

      const isCivitai = host.includes('civitai.com');
      const isHuggingFace =
        host === 'huggingface.co' || host === 'www.huggingface.co' || host === 'hf.co';

      if (isCivitai && tokens.civitaiApiKey?.trim()) {
        dlUrl.searchParams.set('token', tokens.civitaiApiKey.trim());
        headers.Authorization = `Bearer ${tokens.civitaiApiKey.trim()}`;
      } else if (isHuggingFace && tokens.hfToken?.trim()) {
        headers.Authorization = `Bearer ${tokens.hfToken.trim()}`;
      }

      const res = await fetch(dlUrl.toString(), { headers, signal, redirect: 'follow' });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          if (isCivitai) {
            throw new Error(
              'Civitai requires login / API Key to download this model. Add your Civitai API Key in Settings.'
            );
          }
          if (isHuggingFace) {
            throw new Error(
              'Hugging Face requires access token or license acceptance for this gated model. Add your HF Token in Settings.'
            );
          }
          throw new Error(`Remote server rejected download (${res.status} Forbidden/Unauthorized)`);
        }
        throw new Error(`Download failed (${res.status})`);
      }

      if (!res.body) {
        throw new Error('Empty response stream from remote host');
      }

      if (allowHeaderFileName) {
        const disp = res.headers.get('content-disposition') || '';
        const starMatch = disp.match(/filename\*=UTF-8''([^;]+)/i);
        const plainMatch = disp.match(/filename="?([^";]+)"?/i);
        const headerName = starMatch?.[1]
          ? decodeURIComponent(starMatch[1].trim())
          : plainMatch?.[1]?.trim();
        if (headerName) {
          const safe = sanitizeFileName(headerName);
          task.fileName = safe;
          targetPath = path.join(rootDir, safe);
          partPath = `${targetPath}.part`;
          task.targetPath = targetPath;
        }
      }

      const headerLen = Number(res.headers.get('content-length') || 0);
      if (headerLen > 0) {
        task.totalBytes = headerLen;
      }

      let lastEmit = Date.now();
      const writeStream = fs.createWriteStream(partPath);
      const nodeReadable = Readable.fromWeb(
        res.body as unknown as import('node:stream/web').ReadableStream
      );

      nodeReadable.on('data', (chunk: Buffer) => {
        task.downloadedBytes += chunk.length;
        if (task.totalBytes > 0) {
          task.progress = Math.min(0.99, task.downloadedBytes / task.totalBytes);
        }
        const now = Date.now();
        if (now - lastEmit >= 250) {
          lastEmit = now;
          this.emit(task);
        }
      });

      await pipeline(nodeReadable, writeStream, { signal });

      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      fs.renameSync(partPath, targetPath);

      const dir = path.dirname(targetPath);
      const base = path.basename(targetPath, path.extname(targetPath));
      let savedPreviewPath: string | undefined;

      if (req.previewUrl) {
        try {
          const pRes = await fetch(req.previewUrl, {
            headers: { 'User-Agent': 'MatrixHub/1.2' },
            signal: AbortSignal.timeout(10000),
          });
          if (pRes.ok) {
            const pLower = req.previewUrl.toLowerCase();
            const pExt = pLower.includes('.png')
              ? '.preview.png'
              : pLower.includes('.webp')
                ? '.preview.webp'
                : '.preview.jpeg';
            const previewFile = path.join(dir, `${base}${pExt}`);
            const pBuf = Buffer.from(await pRes.arrayBuffer());
            fs.writeFileSync(previewFile, pBuf);
            savedPreviewPath = previewFile;
          }
        } catch {
          // Non-fatal preview failure
        }
      }

      try {
        const cmInfo: Record<string, unknown> = {
          ModelId: task.modelId || null,
          ModelName: task.modelName,
          ModelDescription: req.description || '',
          Nsfw: false,
          Tags: req.tags || [],
          ModelType: req.modelType || task.category,
          VersionId: task.versionId || null,
          VersionName: task.versionName,
          VersionDescription: '',
          AuthorUsername: req.creator || req.source,
          BaseModel: req.baseModel || 'Unknown',
          RemoteFileName: task.fileName,
          FileMetadata: {
            fp: null,
            size: null,
            format: path.extname(task.fileName).replace('.', '') || 'SafeTensor',
          },
          ImportedAt: new Date().toISOString(),
          Hashes: req.sha256 ? { SHA256: req.sha256 } : {},
          TrainedWords: req.trainedWords || [],
          UserTitle: null,
          ThumbnailImageUrl: savedPreviewPath || null,
          Source: 0,
          SourceUrl: req.sourceUrl || normalizedUrl,
        };
        fs.writeFileSync(path.join(dir, `${base}.cm-info.json`), JSON.stringify(cmInfo, null, 2), 'utf8');
      } catch {
        // Non-fatal sidecar failure
      }

      task.progress = 1;
      task.status = 'completed';
      this.emit(task);
      this.onCompleted?.();
    } catch (err) {
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // Ignore cleanup failure
      }
      if (signal.aborted) {
        task.status = 'cancelled';
        task.error = undefined;
      } else {
        task.status = 'failed';
        task.error = err instanceof Error ? err.message : String(err);
      }
      this.emit(task);
    } finally {
      this.aborters.delete(task.id);
    }
  }

  cancel(id: string): boolean {
    const ctrl = this.aborters.get(id);
    if (!ctrl) return false;
    ctrl.abort();
    return true;
  }

  private async runDownload(
    task: ModelDownloadTask,
    model: CivitaiModelResult,
    version: CivitaiModelVersion,
    targetPath: string,
    apiKey: string | undefined,
    signal: AbortSignal
  ): Promise<void> {
    const partPath = `${targetPath}.part`;
    try {
      const dlUrl = new URL(version.downloadUrl);
      if (apiKey && apiKey.trim()) {
        dlUrl.searchParams.set('token', apiKey.trim());
      }

      const headers: Record<string, string> = {
        'User-Agent': 'MatrixHub/1.2',
      };
      if (apiKey && apiKey.trim()) {
        headers.Authorization = `Bearer ${apiKey.trim()}`;
      }

      const res = await fetch(dlUrl.toString(), { headers, signal });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          throw new Error(
            'Civitai requires login / API Key to download this model. Add your Civitai API Key in Settings.'
          );
        }
        throw new Error(`Download failed (${res.status})`);
      }

      if (!res.body) {
        throw new Error('Empty response stream from Civitai');
      }

      const headerLen = Number(res.headers.get('content-length') || 0);
      if (headerLen > 0) {
        task.totalBytes = headerLen;
      }

      let lastEmit = Date.now();
      const writeStream = fs.createWriteStream(partPath);
      const nodeReadable = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);

      nodeReadable.on('data', (chunk: Buffer) => {
        task.downloadedBytes += chunk.length;
        if (task.totalBytes > 0) {
          task.progress = Math.min(0.99, task.downloadedBytes / task.totalBytes);
        }
        const now = Date.now();
        if (now - lastEmit >= 250) {
          lastEmit = now;
          this.emit(task);
        }
      });

      await pipeline(nodeReadable, writeStream, { signal });

      // Atomic rename from .part to final file so LibraryWatcher picks it up cleanly
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      fs.renameSync(partPath, targetPath);

      // Save Stability Matrix sidecar preview & .cm-info.json
      const dir = path.dirname(targetPath);
      const base = path.basename(targetPath, path.extname(targetPath));
      let savedPreviewPath: string | undefined;

      if (version.previewUrl) {
        try {
          const pRes = await fetch(version.previewUrl, {
            headers: { 'User-Agent': 'MatrixHub/1.2' },
            signal: AbortSignal.timeout(10000),
          });
          if (pRes.ok) {
            const pExt = version.previewUrl.toLowerCase().includes('.png') ? '.preview.png' : '.preview.jpeg';
            const previewFile = path.join(dir, `${base}${pExt}`);
            const pBuf = Buffer.from(await pRes.arrayBuffer());
            fs.writeFileSync(previewFile, pBuf);
            savedPreviewPath = previewFile;
          }
        } catch {
          // Non-fatal: model file is already saved
        }
      }

      try {
        const cmInfo = buildCmInfoJson(model, version, savedPreviewPath);
        fs.writeFileSync(path.join(dir, `${base}.cm-info.json`), JSON.stringify(cmInfo, null, 2), 'utf8');
      } catch {
        // Non-fatal sidecar failure
      }

      task.progress = 1;
      task.status = 'completed';
      this.emit(task);
      this.onCompleted?.();
    } catch (err) {
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // Ignore cleanup failure
      }
      if (signal.aborted) {
        task.status = 'cancelled';
        task.error = undefined;
      } else {
        task.status = 'failed';
        task.error = err instanceof Error ? err.message : String(err);
      }
      this.emit(task);
    } finally {
      this.aborters.delete(task.id);
    }
  }
}

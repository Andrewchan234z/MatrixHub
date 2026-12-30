import { create } from 'zustand';
import {
  DEFAULT_STUDIO_PARAMS,
  type GalleryItem,
  type GenerationJob,
  type LocalModel,
  type LoraSelection,
  type ModelDownloadTask,
  type ParsedGenerationMetadata,
  type SavedWorkflow,
  type ServerWsEvent,
  type StudioParams,
  type StudioPreset,
  type SystemStatus,
} from '@matrixhub/shared';
import { api } from '../api/client';
import type { Lang } from '../i18n/translations';

export type AppPage = 'home' | 'models' | 'studio' | 'workflows' | 'gallery' | 'settings';

interface AppState {
  // Navigation & UI
  page: AppPage;
  sidebarExpanded: boolean;
  mobileDrawerOpen: boolean;
  pairModalOpen: boolean;
  globalSearch: string;
  lang: Lang;
  privacyBlur: boolean;
  toast: string | null;

  // Auth
  authChecked: boolean;
  authorized: boolean;
  isLocalhost: boolean;

  // Data
  systemStatus: SystemStatus | null;
  models: LocalModel[];
  isDemoCatalog: boolean;
  downloads: ModelDownloadTask[];
  gallery: GalleryItem[];
  galleryTotal: number;
  gallerySources: string[];
  jobs: GenerationJob[];
  workflows: SavedWorkflow[];
  presets: StudioPreset[];
  wsConnected: boolean;

  // Studio
  studio: StudioParams;
  mobileStudioTab: 'workspace' | 'tasks';
  submitting: boolean;

  // Actions
  setPage: (page: AppPage) => void;
  toggleSidebar: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setPairModalOpen: (open: boolean) => void;
  setGlobalSearch: (q: string) => void;
  setLang: (lang: Lang) => void;
  togglePrivacyBlur: () => void;
  showToast: (msg: string) => void;
  setMobileStudioTab: (tab: 'workspace' | 'tasks') => void;
  setWsConnected: (ok: boolean) => void;
  setAuthorized: (authorized: boolean, isLocalhost?: boolean) => void;

  // Data fetching
  bootstrap: () => Promise<void>;
  refreshSystem: () => Promise<void>;
  refreshModels: () => Promise<void>;
  refreshGallery: () => Promise<void>;
  refreshJobs: () => Promise<void>;
  refreshWorkflowsAndPresets: () => Promise<void>;
  handleWsEvent: (ev: ServerWsEvent) => void;

  // Studio mutations
  updateStudio: (patch: Partial<StudioParams>) => void;
  resetStudio: () => void;
  selectCheckpoint: (model: LocalModel, openStudio?: boolean) => void;
  addLora: (model: LocalModel, openStudio?: boolean) => void;
  toggleLoraEnabled: (id: string) => void;
  updateLoraWeight: (id: string, weight: number) => void;
  removeLora: (id: string) => void;
  lockSeed: (seed: number) => void;
  injectTriggerWord: (word: string) => void;
  applyMetadataToStudio: (meta: ParsedGenerationMetadata) => void;
  sendImageToImg2Img: (dataUrl: string) => void;
  submitGeneration: () => Promise<void>;
  cancelJob: (id: string) => Promise<void>;
}

const LANG_KEY = 'matrixhub_lang';
const PRIVACY_KEY = 'matrixhub_privacy_blur';

export const useAppStore = create<AppState>((set, get) => ({
  page: 'home',
  sidebarExpanded: false,
  mobileDrawerOpen: false,
  pairModalOpen: false,
  globalSearch: '',
  lang: (localStorage.getItem(LANG_KEY) as Lang) || 'en',
  privacyBlur: localStorage.getItem(PRIVACY_KEY) === 'true',
  toast: null,

  authChecked: false,
  authorized: false,
  isLocalhost: true,

  systemStatus: null,
  models: [],
  isDemoCatalog: false,
  downloads: [],
  gallery: [],
  galleryTotal: 0,
  gallerySources: [],
  jobs: [],
  workflows: [],
  presets: [],
  wsConnected: false,

  studio: structuredClone(DEFAULT_STUDIO_PARAMS),
  mobileStudioTab: 'workspace',
  submitting: false,

  setPage: (page) => set({ page, mobileDrawerOpen: false }),
  toggleSidebar: () => set((s) => ({ sidebarExpanded: !s.sidebarExpanded })),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setPairModalOpen: (open) => set({ pairModalOpen: open }),
  setGlobalSearch: (globalSearch) => set({ globalSearch }),
  setLang: (lang) => {
    localStorage.setItem(LANG_KEY, lang);
    set({ lang });
  },
  togglePrivacyBlur: () =>
    set((s) => {
      const next = !s.privacyBlur;
      localStorage.setItem(PRIVACY_KEY, String(next));
      return { privacyBlur: next };
    }),
  showToast: (msg) => {
    set({ toast: msg });
    setTimeout(() => {
      if (get().toast === msg) set({ toast: null });
    }, 3200);
  },
  setMobileStudioTab: (mobileStudioTab) => set({ mobileStudioTab }),
  setWsConnected: (wsConnected) => set({ wsConnected }),
  setAuthorized: (authorized, isLocalhost) =>
    set((s) => ({
      authorized,
      authChecked: true,
      isLocalhost: isLocalhost ?? s.isLocalhost,
    })),

  bootstrap: async () => {
    try {
      const [status, modelsRes, galleryRes, jobsRes, wfRes, presetsRes] = await Promise.all([
        api.systemStatus(),
        api.listModels(),
        api.listGallery({ offset: 0, limit: 60 }),
        api.listJobs(),
        api.listWorkflows(),
        api.listPresets(),
      ]);

      const currentStudio = get().studio;
      let nextCheckpoint = currentStudio.checkpoint;
      if (!nextCheckpoint) {
        const firstCkpt = modelsRes.models.find((m) => m.category === 'checkpoint');
        if (firstCkpt) nextCheckpoint = firstCkpt.relativePath;
      }

      set({
        systemStatus: status,
        models: modelsRes.models,
        isDemoCatalog: modelsRes.isDemoCatalog,
        gallery: galleryRes.items,
        galleryTotal: galleryRes.total,
        gallerySources: galleryRes.sources,
        jobs: jobsRes.jobs,
        workflows: wfRes.workflows,
        presets: presetsRes.presets,
        studio: { ...currentStudio, checkpoint: nextCheckpoint },
      });
    } catch (err) {
      if ((err as Error & { code?: string }).code === 'PAIRING_REQUIRED') {
        set({ authorized: false, authChecked: true });
      }
    }
  },

  refreshSystem: async () => {
    const status = await api.systemStatus();
    set({ systemStatus: status });
  },

  refreshModels: async () => {
    const res = await api.listModels();
    set({ models: res.models, isDemoCatalog: res.isDemoCatalog });
  },

  refreshGallery: async () => {
    const res = await api.listGallery({ offset: 0, limit: 60 });
    set({
      gallery: res.items,
      galleryTotal: res.total,
      gallerySources: res.sources,
    });
  },

  refreshJobs: async () => {
    const res = await api.listJobs();
    set({ jobs: res.jobs });
  },

  refreshWorkflowsAndPresets: async () => {
    const [wfRes, presetsRes] = await Promise.all([api.listWorkflows(), api.listPresets()]);
    set({ workflows: wfRes.workflows, presets: presetsRes.presets });
  },

  handleWsEvent: (ev) => {
    if (ev.type === 'system:status') {
      set({ systemStatus: ev.status });
      return;
    }

    if (ev.type === 'models:updated') {
      void get().refreshModels();
      get().showToast('Model / LoRA library updated automatically');
      return;
    }

    if (ev.type === 'gallery:updated') {
      void get().refreshGallery();
      return;
    }

    if (ev.type === 'download:updated') {
      set((s) => {
        const exists = s.downloads.some((d) => d.id === ev.download.id);
        const nextDownloads = exists
          ? s.downloads.map((d) => (d.id === ev.download.id ? ev.download : d))
          : [ev.download, ...s.downloads];
        return { downloads: nextDownloads.slice(0, 20) };
      });
      if (ev.download.status === 'completed') {
        get().showToast(
          get().lang === 'zh-TW'
            ? `已下載完成：${ev.download.fileName}`
            : `Downloaded: ${ev.download.fileName}`
        );
      } else if (ev.download.status === 'failed') {
        get().showToast(ev.download.error || 'Download failed');
      }
      return;
    }

    if (ev.type === 'job:created') {
      set((s) => ({
        jobs: [ev.job, ...s.jobs.filter((j) => j.id !== ev.job.id)],
      }));
      return;
    }

    if (ev.type === 'job:preview') {
      set((s) => ({
        jobs: s.jobs.map((j) =>
          j.id === ev.jobId
            ? {
                ...j,
                status: 'running',
                progress: ev.progress,
                currentStep: ev.currentStep ?? j.currentStep,
                totalSteps: ev.totalSteps ?? j.totalSteps,
                statusMessage: ev.statusMessage ?? j.statusMessage,
                previewDataUrl: ev.previewDataUrl || j.previewDataUrl,
              }
            : j
        ),
      }));
      return;
    }

    if (
      ev.type === 'job:updated' ||
      ev.type === 'job:completed' ||
      ev.type === 'job:failed' ||
      ev.type === 'job:cancelled'
    ) {
      set((s) => ({
        jobs: s.jobs.map((j) => (j.id === ev.job.id ? ev.job : j)),
      }));
      if (ev.type === 'job:completed') {
        const producedSeed = ev.job.images[0]?.seed;
        if (
          typeof producedSeed === 'number' &&
          Number.isFinite(producedSeed) &&
          producedSeed >= 0 &&
          !get().studio.seedLocked
        ) {
          set((s) => ({
            studio: { ...s.studio, seed: producedSeed },
          }));
        }
        void get().refreshGallery();
      }
    }
  },

  updateStudio: (patch) =>
    set((s) => ({
      studio: { ...s.studio, ...patch },
    })),

  resetStudio: () => {
    const firstCkpt = get().models.find((m) => m.category === 'checkpoint')?.relativePath || '';
    set({
      studio: {
        ...structuredClone(DEFAULT_STUDIO_PARAMS),
        checkpoint: firstCkpt,
      },
    });
    get().showToast('Studio parameters reset');
  },

  selectCheckpoint: (model, openStudio = true) => {
    const isUnet = model.category === 'diffusion_model';
    set((s) => ({
      studio: {
        ...s.studio,
        loaderType: isUnet ? 'unet' : 'checkpoint',
        checkpoint: model.relativePath,
      },
      page: openStudio ? 'studio' : s.page,
      mobileStudioTab: openStudio ? 'workspace' : s.mobileStudioTab,
    }));
    get().showToast(
      `Selected ${isUnet ? 'Diffusion/UNET' : 'checkpoint'}: ${model.displayName}`
    );
  },

  addLora: (model, openStudio = false) => {
    const existing = get().studio.loras.find((l) => l.id === model.id);
    if (existing) {
      if (openStudio) set({ page: 'studio', mobileStudioTab: 'workspace' });
      return;
    }
    const entry: LoraSelection = {
      id: model.id,
      name: model.name,
      displayName: model.displayName,
      relativePath: model.relativePath,
      weight: 0.8,
      enabled: true,
      triggerWords: model.triggerWords,
      previewUrl: model.previewUrl,
      baseModel: model.baseModel,
    };
    set((s) => ({
      studio: { ...s.studio, loras: [...s.studio.loras, entry] },
      page: openStudio ? 'studio' : s.page,
      mobileStudioTab: openStudio ? 'workspace' : s.mobileStudioTab,
    }));
    get().showToast(`Added LoRA: ${model.displayName}`);
  },

  toggleLoraEnabled: (id) =>
    set((s) => ({
      studio: {
        ...s.studio,
        loras: s.studio.loras.map((l) =>
          l.id === id ? { ...l, enabled: l.enabled === false ? true : false } : l
        ),
      },
    })),

  lockSeed: (seed) => {
    if (!Number.isFinite(seed) || seed < 0) return;
    set((s) => ({
      studio: { ...s.studio, seed: Math.floor(seed), seedLocked: true },
    }));
    const lang = get().lang;
    get().showToast(
      lang === 'zh-TW' ? `已鎖定種子：${Math.floor(seed)}` : `Seed locked: ${Math.floor(seed)}`
    );
  },

  updateLoraWeight: (id, weight) =>
    set((s) => ({
      studio: {
        ...s.studio,
        loras: s.studio.loras.map((l) => (l.id === id ? { ...l, weight } : l)),
      },
    })),

  removeLora: (id) =>
    set((s) => ({
      studio: {
        ...s.studio,
        loras: s.studio.loras.filter((l) => l.id !== id),
      },
    })),

  injectTriggerWord: (word) => {
    const trimmed = word.trim();
    if (!trimmed) return;
    const current = get().studio.prompt.trim();
    if (current.toLowerCase().includes(trimmed.toLowerCase())) return;
    set((s) => ({
      studio: {
        ...s.studio,
        prompt: current ? `${current}, ${trimmed}` : trimmed,
      },
    }));
    get().showToast(`Added trigger: ${trimmed}`);
  },

  applyMetadataToStudio: (meta) => {
    const models = get().models;
    const patch: Partial<StudioParams> = { mode: 'txt2img' };
    if (meta.prompt !== undefined) patch.prompt = meta.prompt;
    if (meta.negativePrompt !== undefined) patch.negativePrompt = meta.negativePrompt;
    if (meta.steps) patch.steps = meta.steps;
    if (meta.cfgScale) patch.cfgScale = meta.cfgScale;
    if (meta.seed !== undefined) {
      patch.seed = meta.seed;
      patch.seedLocked = meta.seed >= 0;
    }
    if (meta.sampler) patch.sampler = meta.sampler;
    if (meta.scheduler) patch.scheduler = meta.scheduler;
    if (meta.clipSkip) patch.clipSkip = meta.clipSkip;
    if (meta.width && meta.height) {
      patch.width = meta.width;
      patch.height = meta.height;
      patch.aspectPreset = 'custom';
    }
    if (meta.checkpoint) {
      const ckptLower = meta.checkpoint.toLowerCase();
      const matched = models.find(
        (m) =>
          m.category === 'checkpoint' &&
          (m.relativePath.toLowerCase().includes(ckptLower) ||
            m.displayName.toLowerCase().includes(ckptLower) ||
            m.fileName.toLowerCase().includes(ckptLower))
      );
      patch.checkpoint = matched ? matched.relativePath : meta.checkpoint;
    }
    if (meta.loras && meta.loras.length > 0) {
      patch.loras = meta.loras.map((l, idx) => {
        const matched = models.find(
          (m) =>
            m.category === 'lora' &&
            (m.fileName.toLowerCase().includes(l.name.toLowerCase()) ||
              m.displayName.toLowerCase().includes(l.name.toLowerCase()))
        );
        return {
          id: matched?.id || `parsed-lora-${idx}-${l.name}`,
          name: matched?.name || l.name,
          displayName: matched?.displayName || l.name,
          relativePath: matched?.relativePath || l.name,
          weight: l.weight,
          triggerWords: matched?.triggerWords || [],
          previewUrl: matched?.previewUrl || null,
          baseModel: matched?.baseModel,
        };
      });
    }
    if (meta.hiresScale && meta.hiresScale > 1) {
      patch.hiresFix = {
        ...get().studio.hiresFix,
        enabled: true,
        scale: meta.hiresScale,
        steps: meta.hiresSteps || 14,
        upscaler: meta.hiresUpscaler || get().studio.hiresFix.upscaler,
        denoisingStrength: meta.denoisingStrength || 0.45,
      };
    }

    set((s) => ({
      studio: { ...s.studio, ...patch },
      page: 'studio',
      mobileStudioTab: 'workspace',
    }));
    get().showToast('Loaded generation parameters into Studio');
  },

  sendImageToImg2Img: (dataUrl) => {
    set((s) => ({
      studio: {
        ...s.studio,
        mode: 'img2img',
        initImageDataUrl: dataUrl,
      },
      page: 'studio',
      mobileStudioTab: 'workspace',
    }));
    get().showToast('Image loaded into Img2Img');
  },

  submitGeneration: async () => {
    set({ submitting: true });
    try {
      const current = get().studio;
      const payload: StudioParams = {
        ...current,
        // Unlocked = always roll a fresh random seed; Locked = keep exact positive seed
        seed: current.seedLocked && current.seed >= 0 ? current.seed : -1,
      };
      const { job } = await api.createJob(payload);
      set((s) => ({
        jobs: [job, ...s.jobs.filter((j) => j.id !== job.id)],
        mobileStudioTab: 'tasks',
      }));
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : 'Failed to start generation');
    } finally {
      set({ submitting: false });
    }
  },

  cancelJob: async (id) => {
    try {
      await api.cancelJob(id);
      get().showToast('Cancellation requested');
    } catch {
      // ignore
    }
  },
}));

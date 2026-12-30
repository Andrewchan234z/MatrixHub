import type {
  AppConfig,
  CivArchiveModelDetails,
  CivArchivePlatform,
  CivArchiveSearchResponse,
  CivitaiModelResult,
  CivitaiModelVersion,
  GalleryItem,
  GenerationJob,
  GenericDownloadRequest,
  HuggingFaceRepoFile,
  HuggingFaceRepoItem,
  LlmStatus,
  LocalModel,
  ModelCategory,
  ModelDownloadTask,
  OpenModelDbItem,
  PairedDevice,
  PromptReviseRequest,
  PromptReviseResult,
  SavedWorkflow,
  StudioParams,
  StudioPreset,
  SystemStatus,
  TagSuggestion,
} from '@matrixhub/shared';

const TOKEN_STORAGE_KEY = 'matrixhub_auth_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function withMediaToken(url: string | null | undefined): string | null {
  if (!url) return null;
  const token = getAuthToken();
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 401) {
    const err = new Error('PAIRING_REQUIRED');
    (err as Error & { code?: string }).code = 'PAIRING_REQUIRED';
    throw err;
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  authStatus: () =>
    request<{
      authorized: boolean;
      isLocalhost: boolean;
      requirePairingOnLan: boolean;
      defaultLanguage: 'en' | 'zh-TW';
    }>('/api/auth/status'),

  pair: (payload: { pin?: string; pairCode?: string; deviceName?: string }) =>
    request<{ token: string; device: PairedDevice }>('/api/auth/pair', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pairingInfo: () =>
    request<{
      pin: string;
      pairingUrl: string;
      lanUrls: string[];
      qrDataUrl: string;
      devices: PairedDevice[];
    }>('/api/auth/pairing-info'),

  rotatePin: () =>
    request<{ pin: string; pairingUrl: string; qrDataUrl: string }>('/api/auth/rotate-pin', {
      method: 'POST',
    }),

  revokeDevice: (id: string) =>
    request<{ ok: boolean }>(`/api/auth/devices/${id}`, { method: 'DELETE' }),

  systemStatus: () => request<SystemStatus>('/api/system/status'),

  getConfig: () => request<AppConfig>('/api/system/config'),

  updateConfig: (patch: Partial<AppConfig>) =>
    request<{ config: AppConfig; status: SystemStatus }>('/api/system/config', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  rescan: () => request<{ ok: boolean; status: SystemStatus }>('/api/system/rescan', { method: 'POST' }),

  listModels: (params?: { category?: ModelCategory; search?: string; baseModel?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    if (params?.baseModel) qs.set('baseModel', params.baseModel);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      models: LocalModel[];
      isDemoCatalog: boolean;
      counts: Record<ModelCategory, number>;
    }>(`/api/models${suffix}`);
  },

  toggleModelFavorite: (id: string) =>
    request<{ id: string; favorite: boolean }>(`/api/models/${id}/favorite`, { method: 'POST' }),

  listGallery: (params?: {
    search?: string;
    favorites?: boolean;
    source?: string;
    sort?: 'newest' | 'oldest' | 'size_desc' | 'name_asc' | 'random';
    seed?: number;
    offset?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.favorites) qs.set('favorites', 'true');
    if (params?.source) qs.set('source', params.source);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.seed) qs.set('seed', String(params.seed));
    if (params?.offset) qs.set('offset', String(params.offset));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: GalleryItem[]; total: number; sources: string[] }>(
      `/api/gallery${suffix}`
    );
  },

  getGalleryItem: (id: string) => request<{ item: GalleryItem }>(`/api/gallery/${id}`),

  searchTags: (q: string, limit = 12) =>
    request<{ tags: TagSuggestion[]; meta: { count: number; source: string } }>(
      `/api/tags?q=${encodeURIComponent(q)}&limit=${limit}`
    ),

  toggleGalleryFavorite: (id: string) =>
    request<{ id: string; favorite: boolean }>(`/api/gallery/${id}/favorite`, { method: 'POST' }),

  batchFavoriteGallery: (ids: string[], favorite: boolean) =>
    request<{ ok: boolean; updated: number }>('/api/gallery/batch-favorite', {
      method: 'POST',
      body: JSON.stringify({ ids, favorite }),
    }),

  batchDeleteGallery: (ids: string[]) =>
    request<{ ok: boolean; deleted: number }>('/api/gallery/batch-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  deleteGalleryItem: (id: string) =>
    request<{ ok: boolean }>(`/api/gallery/${id}`, { method: 'DELETE' }),

  listJobs: () => request<{ jobs: GenerationJob[] }>('/api/jobs'),

  createJob: (params: StudioParams) =>
    request<{ job: GenerationJob }>('/api/jobs', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  cancelJob: (id: string) =>
    request<{ ok: boolean }>(`/api/jobs/${id}/cancel`, { method: 'POST' }),

  deleteJob: (id: string) =>
    request<{ ok: boolean }>(`/api/jobs/${id}`, { method: 'DELETE' }),

  listWorkflows: () => request<{ workflows: SavedWorkflow[] }>('/api/workflows'),

  saveWorkflow: (payload: {
    name: string;
    description?: string;
    tags?: string[];
    graph: Record<string, unknown>;
  }) =>
    request<{ workflow: SavedWorkflow }>('/api/workflows', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteWorkflow: (id: string) =>
    request<{ ok: boolean }>(`/api/workflows/${id}`, { method: 'DELETE' }),

  listPresets: () => request<{ presets: StudioPreset[] }>('/api/presets'),

  savePreset: (payload: { name: string; description?: string; params: StudioPreset['params'] }) =>
    request<{ preset: StudioPreset }>('/api/presets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deletePreset: (id: string) =>
    request<{ ok: boolean }>(`/api/presets/${id}`, { method: 'DELETE' }),

  // Civitai Model Browser & Downloader
  searchCivitai: (params: {
    query?: string;
    type?: string;
    baseModel?: string;
    sort?: 'Most Downloaded' | 'Highest Rated' | 'Newest';
    nsfw?: boolean;
    limit?: number;
    cursor?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.query) qs.set('query', params.query);
    if (params.type && params.type !== 'All') qs.set('type', params.type);
    if (params.baseModel && params.baseModel !== 'All') qs.set('baseModel', params.baseModel);
    if (params.sort) qs.set('sort', params.sort);
    if (params.nsfw) qs.set('nsfw', 'true');
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.cursor) qs.set('cursor', params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: CivitaiModelResult[]; nextCursor?: string }>(
      `/api/browser/civitai${suffix}`
    );
  },

  listDownloads: () => request<{ downloads: ModelDownloadTask[] }>('/api/browser/downloads'),

  startDownload: (model: CivitaiModelResult, version: CivitaiModelVersion) =>
    request<{ download: ModelDownloadTask }>('/api/browser/download', {
      method: 'POST',
      body: JSON.stringify({ model, version }),
    }),

  cancelDownload: (id: string) =>
    request<{ ok: boolean }>(`/api/browser/downloads/${id}/cancel`, { method: 'POST' }),

  // CivArchive (Multi-Platform including TensorArt)
  searchCivArchive: (params: {
    q?: string;
    platform?: CivArchivePlatform;
    sort?: 'newest' | 'oldest' | 'top' | 'relevance' | 'deleted_newest' | 'deleted_oldest';
    rating?: 'all' | 'explicit' | 'safe';
    platformStatus?: 'all' | 'available' | 'deleted';
    kind?: 'all' | 'version' | 'user' | 'file' | 'model' | 'article';
    period?: 'week' | 'month' | 'quarter' | 'half' | 'year' | 'all';
    type?: string;
    baseModel?: string;
    page?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.platform) qs.set('platform', params.platform);
    if (params.sort) qs.set('sort', params.sort);
    if (params.rating) qs.set('rating', params.rating);
    if (params.platformStatus) qs.set('platformStatus', params.platformStatus);
    if (params.kind) qs.set('kind', params.kind);
    if (params.period) qs.set('period', params.period);
    if (params.type && params.type !== 'all' && params.type !== 'All') qs.set('type', params.type);
    if (params.baseModel && params.baseModel !== 'all' && params.baseModel !== 'All') {
      qs.set('baseModel', params.baseModel);
    }
    if (params.page && params.page > 1) qs.set('page', String(params.page));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<CivArchiveSearchResponse>(`/api/browser/civarchive${suffix}`);
  },

  getCivArchiveDetails: (url: string) =>
    request<CivArchiveModelDetails>(
      `/api/browser/civarchive/details?url=${encodeURIComponent(url)}`
    ),

  // Hugging Face Hub
  searchHuggingFace: (params: {
    q?: string;
    filter?: string;
    sort?: 'downloads' | 'likes' | 'lastModified';
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.filter && params.filter !== 'all') qs.set('filter', params.filter);
    if (params.sort) qs.set('sort', params.sort);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: HuggingFaceRepoItem[] }>(`/api/browser/huggingface${suffix}`);
  },

  getHuggingFaceFiles: (repoId: string) =>
    request<{ repoId: string; files: HuggingFaceRepoFile[] }>(
      `/api/browser/huggingface/files?repoId=${encodeURIComponent(repoId)}`
    ),

  // OpenModelDB
  searchOpenModelDb: (params: {
    q?: string;
    scale?: string;
    arch?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.scale && params.scale !== 'all') qs.set('scale', params.scale);
    if (params.arch && params.arch !== 'all') qs.set('arch', params.arch);
    if (params.page && params.page > 1) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      items: OpenModelDbItem[];
      total: number;
      page: number;
      totalPages: number;
      architectures: string[];
    }>(`/api/browser/openmodeldb${suffix}`);
  },

  // Generic / Direct URL Download
  startGenericDownload: (payload: GenericDownloadRequest) =>
    request<{ download: ModelDownloadTask }>('/api/browser/download-generic', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Local LLM Prompt Revise Machine
  getLlmStatus: () => request<LlmStatus>('/api/llm/status'),

  revisePrompt: (payload: PromptReviseRequest) =>
    request<PromptReviseResult>('/api/prompt/revise', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

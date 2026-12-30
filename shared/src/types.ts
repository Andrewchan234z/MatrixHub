export type BackendType = 'comfyui' | 'forge' | 'mock';
export type BackendPreference = 'auto' | BackendType;

export type ModelCategory =
  | 'checkpoint'
  | 'diffusion_model'
  | 'lora'
  | 'vae'
  | 'controlnet'
  | 'embedding'
  | 'upscaler';

export type StudioMode = 'txt2img' | 'img2img' | 'workflow';

export type AspectPreset = 'portrait' | 'landscape' | 'square' | 'custom';

export interface LocalModel {
  id: string;
  name: string;
  displayName: string;
  versionName?: string;
  relativePath: string;
  fileName: string;
  category: ModelCategory;
  baseModel: string; // e.g., 'SDXL', 'Illustrious', 'Pony', 'Anima', 'Flux.1', 'SD 1.5'
  sizeBytes: number;
  modifiedAt: string;
  previewUrl: string | null;
  tags: string[];
  triggerWords: string[];
  description?: string;
  sourceUrl?: string;
  civitaiModelId?: number;
  civitaiVersionId?: number;
  sha256?: string;
  favorite?: boolean;
}

export interface LoraSelection {
  id: string;
  name: string;
  displayName: string;
  relativePath: string;
  weight: number;
  clipWeight?: number;
  enabled?: boolean;
  triggerWords: string[];
  previewUrl?: string | null;
  baseModel?: string;
}

export interface ControlNetConfig {
  enabled: boolean;
  model: string;
  preprocessor: string;
  weight: number;
  startPercent: number;
  endPercent: number;
  imageDataUrl?: string;
}

export interface HiresFixConfig {
  enabled: boolean;
  upscaler: string;
  scale: number;
  steps: number;
  denoisingStrength: number;
}

export interface ADetailerConfig {
  enabled: boolean;
  model: string;
  prompt?: string;
  negativePrompt?: string;
  confidence: number;
  denoisingStrength: number;
}

export interface StudioParams {
  mode: StudioMode;
  backend?: BackendPreference;
  loaderType?: 'checkpoint' | 'unet';
  checkpoint: string;
  textEncoder?: string;
  clipType?: string;
  vae: string;
  loras: LoraSelection[];
  embeddings: string[];
  prompt: string;
  negativePrompt: string;
  aspectPreset: AspectPreset;
  width: number;
  height: number;
  sampler: string;
  scheduler: string;
  steps: number;
  cfgScale: number;
  seed: number; // -1 for random
  seedLocked?: boolean;
  clipSkip: number;
  ensd?: number;
  batchSize: number;
  batchCount: number;
  // Img2Img
  initImageDataUrl?: string;
  denoisingStrength: number;
  // Post-processing
  hiresFix: HiresFixConfig;
  adetailer: ADetailerConfig;
  controlNet: ControlNetConfig;
  // Workflow mode
  workflowId?: string;
  workflowInputs?: Record<string, string | number | boolean>;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface GeneratedImage {
  id: string;
  url: string;
  thumbnailUrl?: string;
  fileName: string;
  width?: number;
  height?: number;
  seed?: number;
  metadata?: ParsedGenerationMetadata;
}

export interface GenerationJob {
  id: string;
  status: JobStatus;
  backend: BackendType;
  params: StudioParams;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  progress: number; // 0..1
  currentStep?: number;
  totalSteps?: number;
  statusMessage?: string;
  previewDataUrl?: string;
  images: GeneratedImage[];
  error?: string;
}

export interface ParsedGenerationMetadata {
  source: 'a1111' | 'comfyui' | 'unknown';
  prompt?: string;
  negativePrompt?: string;
  steps?: number;
  sampler?: string;
  scheduler?: string;
  cfgScale?: number;
  seed?: number;
  width?: number;
  height?: number;
  checkpoint?: string;
  vae?: string;
  clipSkip?: number;
  denoisingStrength?: number;
  loras?: Array<{ name: string; weight: number }>;
  hiresUpscaler?: string;
  hiresScale?: number;
  hiresSteps?: number;
  rawText?: string;
}

export interface GalleryItem {
  id: string;
  fileName: string;
  relativePath: string;
  sourceFolder: string;
  url: string;
  thumbnailUrl?: string;
  sizeBytes: number;
  createdAt: string;
  width?: number;
  height?: number;
  favorite: boolean;
  metadata?: ParsedGenerationMetadata;
}

export interface TagSuggestion {
  tag: string;
  category: number; // 0=general, 1=artist, 3=copyright, 4=character, 5=meta
  count: number;
  aliases?: string[];
}

export interface WorkflowField {
  id: string; // `${nodeId}.${inputKey}`
  nodeId: string;
  nodeTitle: string;
  nodeType: string;
  inputKey: string;
  label: string;
  fieldType: 'text' | 'textarea' | 'number' | 'seed' | 'checkpoint' | 'lora' | 'sampler' | 'scheduler' | 'image' | 'boolean';
  defaultValue: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
}

export interface SavedWorkflow {
  id: string;
  name: string;
  description: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  fields: WorkflowField[];
  graph: Record<string, unknown>;
}

export interface StudioPreset {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  params: Partial<StudioParams>;
}

export interface BackendHealth {
  type: BackendType;
  name: string;
  url: string;
  online: boolean;
  latencyMs?: number;
  activeModel?: string;
  samplers?: string[];
  schedulers?: string[];
  upscalers?: string[];
  error?: string;
}

export interface GpuStats {
  available: boolean;
  name: string;
  vramUsedMb: number;
  vramTotalMb: number;
  utilizationPercent?: number;
  temperatureC?: number;
  source: 'nvidia-smi' | 'comfyui' | 'forge' | 'mock';
}

export interface SystemStatus {
  activeBackend: BackendType;
  preferredBackend: BackendPreference;
  backends: BackendHealth[];
  gpu: GpuStats;
  stabilityMatrixDataDir: string;
  stabilityMatrixDetected: boolean;
  installedPackages: string[];
  modelCounts: Record<ModelCategory, number>;
  galleryCount: number;
  lanUrls: string[];
  port: number;
  publicBaseUrl?: string;
}

export interface CivitaiModelVersion {
  id: number;
  name: string;
  baseModel: string;
  trainedWords: string[];
  downloadUrl: string;
  fileName: string;
  sizeKb: number;
  sha256?: string;
  previewUrl: string | null;
}

export interface CivitaiModelResult {
  id: number;
  name: string;
  type: string;
  description: string;
  nsfw: boolean;
  tags: string[];
  creator: string;
  stats: {
    downloadCount: number;
    thumbsUpCount: number;
  };
  versions: CivitaiModelVersion[];
}

export interface ModelDownloadTask {
  id: string;
  modelId: number;
  versionId: number;
  source?: 'civitai' | 'civarchive' | 'huggingface' | 'openmodeldb' | 'direct';
  sourceKey?: string;
  targetFolder?: DownloadTargetFolder;
  modelName: string;
  versionName: string;
  category: ModelCategory;
  baseModel: string;
  fileName: string;
  targetPath: string;
  status: 'downloading' | 'completed' | 'failed' | 'cancelled';
  downloadedBytes: number;
  totalBytes: number;
  progress: number; // 0..1
  error?: string;
}

export type DownloadTargetFolder =
  | 'StableDiffusion'
  | 'DiffusionModels'
  | 'Lora'
  | 'VAE'
  | 'TextEncoders'
  | 'ControlNet'
  | 'Embeddings'
  | 'ESRGAN';

export type CivArchivePlatform =
  | 'all'
  | 'civitai'
  | 'tensorart'
  | 'seaart'
  | 'civision'
  | 'pixai'
  | 'tungsten'
  | 'yodayo'
  | 'moescape'
  | 'shakker'
  | 'huggingface'
  | 'modelscope'
  | 'modelscope_cn';

export interface CivArchiveSearchItem {
  id: string;
  name: string;
  type: string;
  kind: string;
  isNsfw: boolean;
  downloadCount: number;
  url: string;
  baseModel?: string;
  imageUrl?: string | null;
  isDeleted: boolean;
  createdAt?: string | null;
  username?: string;
  platform?: string;
  tags: string[];
}

export interface CivArchiveSearchResponse {
  results: CivArchiveSearchItem[];
  totalHits: number;
  page: number;
  filterOptions: {
    baseModels: string[];
    modelTypes: string[];
  };
}

export interface CivArchiveMirror {
  filename?: string;
  url: string;
  source: string;
  shortLabel?: string;
  isDeleted: boolean;
  isGated: boolean;
  isPaid: boolean;
}

export interface CivArchiveModelFile {
  name: string;
  sizeKb: number;
  downloadUrl?: string;
  sha256?: string;
  isPrimary: boolean;
  mirrors: CivArchiveMirror[];
}

export interface CivArchiveModelDetails {
  id: string;
  name: string;
  type: string;
  description: string;
  username?: string;
  platform?: string;
  platformName?: string;
  isNsfw: boolean;
  downloadCount: number;
  tags: string[];
  versions: Array<{ id: string; name: string; href: string }>;
  version?: {
    id: string;
    name: string;
    baseModel: string;
    trainedWords: string[];
    description?: string;
    files: CivArchiveModelFile[];
    images: Array<{ url: string }>;
  };
  sourceUrl: string;
}

export interface HuggingFaceRepoItem {
  id: string;
  author: string;
  name: string;
  downloads: number;
  likes: number;
  lastModified?: string;
  pipelineTag?: string;
  tags: string[];
  gated: boolean;
}

export interface HuggingFaceRepoFile {
  path: string;
  fileName: string;
  sizeBytes: number;
  downloadUrl: string;
  suggestedFolder: DownloadTargetFolder;
}

export interface OpenModelDbDownloadLink {
  fileName: string;
  url: string;
  sizeBytes: number;
  sha256?: string;
  type?: string;
}

export interface OpenModelDbItem {
  id: string;
  name: string;
  author: string;
  architecture: string;
  scale: number;
  license?: string;
  description?: string;
  tags: string[];
  date?: string;
  thumbnailUrl: string | null;
  downloads: OpenModelDbDownloadLink[];
}

export interface GenericDownloadRequest {
  source: 'civitai' | 'civarchive' | 'huggingface' | 'openmodeldb' | 'direct';
  modelName: string;
  versionName?: string;
  fileName?: string;
  downloadUrl: string;
  targetFolder: DownloadTargetFolder;
  baseModel?: string;
  modelType?: string;
  trainedWords?: string[];
  tags?: string[];
  description?: string;
  creator?: string;
  sha256?: string;
  previewUrl?: string | null;
  sourceUrl?: string;
  sizeBytes?: number;
  externalModelId?: string | number;
  externalVersionId?: string | number;
}

export type PromptReviseMode = 'enhance' | 'translate' | 'refine' | 'creative';

export interface LlmStatus {
  available: boolean;
  provider: 'ollama' | 'lmstudio' | 'builtin';
  endpoint?: string;
  models: string[];
  activeModel?: string;
  error?: string;
}

export interface PromptReviseRequest {
  prompt: string;
  negativePrompt?: string;
  mode: PromptReviseMode;
  instruction?: string;
  baseModel?: string;
  loraTriggerWords?: string[];
  modelOverride?: string;
  lang?: 'en' | 'zh-TW';
}

export interface PromptReviseResult {
  prompt: string;
  negativePrompt?: string;
  engine: 'ollama' | 'lmstudio' | 'builtin';
  modelUsed: string;
  notes?: string;
}

export interface AppConfig {
  port: number;
  host: string;
  stabilityMatrixDataDir: string;
  activeBackend: BackendPreference;
  backends: {
    comfyui: { url: string; enabled: boolean };
    forge: { url: string; enabled: boolean };
  };
  auth: {
    requirePairingOnLan: boolean;
    trustLocalhost: boolean;
  };
  remote: {
    publicBaseUrl: string;
  };
  civitai?: {
    apiKey: string;
  };
  huggingface?: {
    token: string;
  };
  llm?: {
    provider: 'auto' | 'ollama' | 'lmstudio' | 'builtin';
    ollamaUrl: string;
    lmStudioUrl: string;
    model: string;
  };
  defaultLanguage: 'en' | 'zh-TW';
}

export interface PairedDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string;
  ip?: string;
}

export type ServerWsEvent =
  | { type: 'job:created'; job: GenerationJob }
  | { type: 'job:updated'; job: GenerationJob }
  | { type: 'job:preview'; jobId: string; previewDataUrl: string; progress: number; currentStep?: number; totalSteps?: number; statusMessage?: string }
  | { type: 'job:completed'; job: GenerationJob }
  | { type: 'job:failed'; job: GenerationJob }
  | { type: 'job:cancelled'; job: GenerationJob }
  | { type: 'models:updated'; counts: Record<ModelCategory, number> }
  | { type: 'gallery:updated'; count: number }
  | { type: 'download:updated'; download: ModelDownloadTask }
  | { type: 'system:status'; status: SystemStatus };

export const DEFAULT_STUDIO_PARAMS: StudioParams = {
  mode: 'txt2img',
  backend: 'auto',
  checkpoint: '',
  vae: 'Automatic',
  loras: [],
  embeddings: [],
  prompt: '',
  negativePrompt: 'lowres, bad anatomy, bad hands, text, error, worst quality, low quality, blurry',
  aspectPreset: 'portrait',
  width: 768,
  height: 1152,
  sampler: 'euler_ancestral',
  scheduler: 'normal',
  steps: 24,
  cfgScale: 6.5,
  seed: -1,
  seedLocked: false,
  clipSkip: 2,
  ensd: 31337,
  batchSize: 1,
  batchCount: 1,
  denoisingStrength: 0.55,
  hiresFix: {
    enabled: false,
    upscaler: '4x-UltraSharp',
    scale: 1.5,
    steps: 14,
    denoisingStrength: 0.45,
  },
  adetailer: {
    enabled: false,
    model: 'face_yolov8n.pt',
    confidence: 0.3,
    denoisingStrength: 0.4,
  },
  controlNet: {
    enabled: false,
    model: '',
    preprocessor: 'none',
    weight: 1.0,
    startPercent: 0,
    endPercent: 1,
  },
};

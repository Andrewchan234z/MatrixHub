import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { LocalModel, ModelCategory } from '@matrixhub/shared';
import { readJsonState, writeJsonState } from '../config.js';

const MODEL_EXTENSIONS = new Set(['.safetensors', '.ckpt', '.pt', '.pth', '.bin', '.gguf', '.onnx']);
const PREVIEW_EXTENSIONS = ['.preview.png', '.preview.jpg', '.preview.jpeg', '.preview.webp', '.png', '.jpg', '.jpeg', '.webp'];

const FOLDER_MAP: Array<{ folder: string; category: ModelCategory }> = [
  { folder: 'StableDiffusion', category: 'checkpoint' },
  { folder: 'DiffusionModels', category: 'diffusion_model' },
  { folder: 'Lora', category: 'lora' },
  { folder: 'LyCORIS', category: 'lora' },
  { folder: 'VAE', category: 'vae' },
  { folder: 'ControlNet', category: 'controlnet' },
  { folder: 'Embeddings', category: 'embedding' },
  { folder: 'ESRGAN', category: 'upscaler' },
  { folder: 'RealESRGAN', category: 'upscaler' },
  { folder: 'SwinIR', category: 'upscaler' },
];

const FAVORITES_FILE = 'favorite-models.json';

interface SidecarMetadata {
  displayName?: string;
  versionName?: string;
  baseModel?: string;
  tags: string[];
  triggerWords: string[];
  description?: string;
  sourceUrl?: string;
  thumbnailPath?: string;
  civitaiModelId?: number;
  civitaiVersionId?: number;
  sha256?: string;
}

export function inferBaseModel(fileName: string, relativePath: string): string {
  const combined = `${relativePath} ${fileName}`.toLowerCase();
  if (combined.includes('anima')) return 'Anima';
  if (combined.includes('illustrious') || combined.includes('ilxl') || combined.includes('noobai') || combined.includes('ilv')) {
    return 'Illustrious';
  }
  if (combined.includes('pony') || combined.includes('pdxl')) return 'Pony';
  if (combined.includes('flux')) return 'Flux.1';
  if (combined.includes('wan')) return 'Wan Video';
  if (combined.includes('sd3') || combined.includes('sd3.5')) return 'SD 3.5';
  if (combined.includes('sdxl') || combined.includes('xl_') || combined.includes('_xl')) return 'SDXL';
  if (combined.includes('sd15') || combined.includes('1.5') || combined.includes('sd1.5')) return 'SD 1.5';
  return 'SDXL';
}

function readSidecarMetadata(filePath: string): SidecarMetadata {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  const candidates = [
    path.join(dir, `${base}.cm-info.json`),
    path.join(dir, `${base}.civitai.info`),
    path.join(dir, `${base}.json`),
  ];

  const meta: SidecarMetadata = { tags: [], triggerWords: [] };

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(candidate, 'utf8')) as Record<string, unknown>;
      const modelName = raw.UserTitle ?? raw.ModelName ?? raw.name ?? raw.modelName;
      if (typeof modelName === 'string' && modelName.trim() && !meta.displayName) {
        meta.displayName = modelName.trim();
      }
      const versionName = raw.VersionName ?? raw.versionName;
      if (typeof versionName === 'string' && versionName.trim() && !meta.versionName) {
        meta.versionName = versionName.trim();
      }
      const baseModel = raw.BaseModel ?? raw.baseModel;
      if (typeof baseModel === 'string' && baseModel.trim() && !meta.baseModel) {
        meta.baseModel = baseModel.trim();
      }
      const desc = raw.ModelDescription ?? raw.description ?? raw.Notes;
      if (typeof desc === 'string' && desc.trim() && !meta.description) {
        meta.description = desc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
      }
      const trainedWords = raw.TrainedWords ?? raw.trainedWords;
      if (Array.isArray(trainedWords)) {
        for (const w of trainedWords) {
          if (typeof w === 'string' && w.trim() && !meta.triggerWords.includes(w.trim())) {
            meta.triggerWords.push(w.trim());
          }
        }
      }
      // Fallback: extract "Trigger Word: <code>foo</code>" from HTML ModelDescription when TrainedWords is empty
      if (meta.triggerWords.length === 0 && typeof desc === 'string') {
        const twMatch = desc.match(/Trigger\s*Words?\s*[:：]\s*(?:<[^>]+>)*\s*([^<\n,;]{2,48})/i);
        if (twMatch?.[1]) {
          const candidateWord = twMatch[1].replace(/[`'"]/g, '').trim();
          if (candidateWord && !meta.triggerWords.includes(candidateWord)) {
            meta.triggerWords.push(candidateWord);
          }
        }
      }
      const tags = raw.Tags ?? raw.tags ?? raw.Categories;
      if (Array.isArray(tags)) {
        for (const t of tags) {
          if (typeof t === 'string' && t.trim() && !meta.tags.includes(t.trim())) {
            meta.tags.push(t.trim());
          }
        }
      }
      if (typeof raw.ModelId === 'number') meta.civitaiModelId = raw.ModelId;
      if (typeof raw.VersionId === 'number') meta.civitaiVersionId = raw.VersionId;
      if (typeof raw.SourceUrl === 'string' && raw.SourceUrl) meta.sourceUrl = raw.SourceUrl;
      if (typeof raw.ThumbnailImageUrl === 'string' && fs.existsSync(raw.ThumbnailImageUrl)) {
        meta.thumbnailPath = raw.ThumbnailImageUrl;
      }
      const hashes = raw.Hashes as Record<string, unknown> | undefined;
      if (typeof raw.Sha256 === 'string') {
        meta.sha256 = raw.Sha256;
      } else if (hashes && typeof hashes.SHA256 === 'string') {
        meta.sha256 = hashes.SHA256;
      }
    } catch {
      // Ignore malformed sidecar JSON
    }
  }

  return meta;
}

function findPreviewFile(filePath: string): string | null {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  for (const suffix of PREVIEW_EXTENSIONS) {
    const candidate = path.join(dir, `${base}${suffix}`);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function stableId(category: ModelCategory, relativePath: string): string {
  return crypto
    .createHash('sha1')
    .update(`${category}:${relativePath.replace(/\\/g, '/')}`)
    .digest('hex')
    .slice(0, 14);
}

export function scanStabilityMatrixModels(dataDir: string): {
  models: LocalModel[];
  previewPaths: Map<string, string>;
} {
  const models: LocalModel[] = [];
  const previewPaths = new Map<string, string>();
  const modelsRoot = path.join(dataDir, 'Models');

  if (!dataDir || !fs.existsSync(modelsRoot)) {
    return { models, previewPaths };
  }

  const walk = (dir: string, root: string, category: ModelCategory) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, root, category);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!MODEL_EXTENSIONS.has(ext)) continue;

      let stat: fs.Stats;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      const relativePath = path.relative(root, fullPath).replace(/\\/g, '/');
      const id = stableId(category, relativePath);
      const sidecar = readSidecarMetadata(fullPath);
      const preview = sidecar.thumbnailPath || findPreviewFile(fullPath);
      if (preview) {
        previewPaths.set(id, preview);
      }

      const nameWithoutExt = path.basename(entry.name, ext);
      models.push({
        id,
        name: relativePath,
        displayName: sidecar.displayName || nameWithoutExt,
        versionName: sidecar.versionName,
        relativePath,
        fileName: entry.name,
        category,
        baseModel: sidecar.baseModel || inferBaseModel(entry.name, relativePath),
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        previewUrl: preview ? `/media/model-preview/${id}` : null,
        tags: sidecar.tags,
        triggerWords: sidecar.triggerWords,
        description: sidecar.description,
        sourceUrl: sidecar.sourceUrl,
        civitaiModelId: sidecar.civitaiModelId,
        civitaiVersionId: sidecar.civitaiVersionId,
        sha256: sidecar.sha256,
      });
    }
  };

  for (const mapping of FOLDER_MAP) {
    const targetDir = path.join(modelsRoot, mapping.folder);
    if (fs.existsSync(targetDir)) {
      walk(targetDir, targetDir, mapping.category);
    }
  }

  models.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return { models, previewPaths };
}

export const DEMO_MODELS: LocalModel[] = [
  {
    id: 'demo-ckpt-illustrious',
    name: 'Illustrious/waiNSFWIllustrious_v140.safetensors',
    displayName: 'WAI-Illustrious-SDXL v14',
    relativePath: 'Illustrious/waiNSFWIllustrious_v140.safetensors',
    fileName: 'waiNSFWIllustrious_v140.safetensors',
    category: 'checkpoint',
    baseModel: 'Illustrious',
    sizeBytes: 6_938_040_000,
    modifiedAt: '2026-12-20T10:00:00.000Z',
    previewUrl: null,
    tags: ['Anime', 'Illustration', 'High Detail'],
    triggerWords: ['masterpiece', 'best quality', 'amazing quality'],
    description: 'High-coherence anime and illustration checkpoint optimized for Illustrious-XL tags.',
  },
  {
    id: 'demo-ckpt-flux',
    name: 'Flux/flux1-dev-fp8.safetensors',
    displayName: 'FLUX.1 Dev FP8',
    relativePath: 'Flux/flux1-dev-fp8.safetensors',
    fileName: 'flux1-dev-fp8.safetensors',
    category: 'checkpoint',
    baseModel: 'Flux.1',
    sizeBytes: 11_900_000_000,
    modifiedAt: '2026-12-19T14:30:00.000Z',
    previewUrl: null,
    tags: ['Photoreal', 'Typography', 'Concept Art'],
    triggerWords: [],
    description: '12B rectified flow transformer with strong prompt adherence and crisp text rendering.',
  },
  {
    id: 'demo-ckpt-juggernaut',
    name: 'SDXL/juggernautXL_ragnarok.safetensors',
    displayName: 'Juggernaut XL Ragnarok',
    relativePath: 'SDXL/juggernautXL_ragnarok.safetensors',
    fileName: 'juggernautXL_ragnarok.safetensors',
    category: 'checkpoint',
    baseModel: 'SDXL',
    sizeBytes: 7_105_000_000,
    modifiedAt: '2026-12-18T09:15:00.000Z',
    previewUrl: null,
    tags: ['Photoreal', 'Cinematic', 'Portrait'],
    triggerWords: ['cinematic lighting', 'photorealistic'],
    description: 'General-purpose cinematic photography and realistic portrait SDXL checkpoint.',
  },
  {
    id: 'demo-ckpt-noobai',
    name: 'Illustrious/noobaiXL_vPred10.safetensors',
    displayName: 'NoobAI-XL v-Pred 1.0',
    relativePath: 'Illustrious/noobaiXL_vPred10.safetensors',
    fileName: 'noobaiXL_vPred10.safetensors',
    category: 'checkpoint',
    baseModel: 'Illustrious',
    sizeBytes: 6_617_000_000,
    modifiedAt: '2026-12-15T16:45:00.000Z',
    previewUrl: null,
    tags: ['Anime', 'v-Prediction', 'Character'],
    triggerWords: ['newest', 'highres', 'absurdres'],
    description: 'Deep color contrast and dynamic lighting v-prediction anime base model.',
  },
  {
    id: 'demo-lora-cyberpunk',
    name: 'Styles/neon_cyberpunk_xl.safetensors',
    displayName: 'Neon Rain Cyberpunk XL',
    relativePath: 'Styles/neon_cyberpunk_xl.safetensors',
    fileName: 'neon_cyberpunk_xl.safetensors',
    category: 'lora',
    baseModel: 'SDXL',
    sizeBytes: 228_000_000,
    modifiedAt: '2026-12-21T08:00:00.000Z',
    previewUrl: null,
    tags: ['Sci-Fi', 'Lighting', 'Style'],
    triggerWords: ['neon rain', 'cyberpunk reflections', 'volumetric fog'],
    description: 'Adds wet street reflections, holographic signage, and rim lighting.',
  },
  {
    id: 'demo-lora-painterly',
    name: 'Styles/impasto_ink_illustrious.safetensors',
    displayName: 'Impasto & Ink Wash',
    relativePath: 'Styles/impasto_ink_illustrious.safetensors',
    fileName: 'impasto_ink_illustrious.safetensors',
    category: 'lora',
    baseModel: 'Illustrious',
    sizeBytes: 184_000_000,
    modifiedAt: '2026-12-20T18:20:00.000Z',
    previewUrl: null,
    tags: ['Illustration', 'Brushwork', 'Artistic'],
    triggerWords: ['impasto brush', 'ink wash', 'expressive strokes'],
    description: 'Rich textured brush strokes blended with clean linework.',
  },
  {
    id: 'demo-lora-detailer',
    name: 'Utility/add_detail_xl.safetensors',
    displayName: 'Detail Tweaker XL',
    relativePath: 'Utility/add_detail_xl.safetensors',
    fileName: 'add_detail_xl.safetensors',
    category: 'lora',
    baseModel: 'SDXL',
    sizeBytes: 112_000_000,
    modifiedAt: '2026-12-12T12:00:00.000Z',
    previewUrl: null,
    tags: ['Enhancer', 'Texture'],
    triggerWords: [],
    description: 'Adjusts micro-texture richness from -1.0 (smooth) to +1.5 (intricate).',
  },
  {
    id: 'demo-vae-sdxl',
    name: 'sdxl_vae.safetensors',
    displayName: 'SDXL VAE Fix fp16',
    relativePath: 'sdxl_vae.safetensors',
    fileName: 'sdxl_vae.safetensors',
    category: 'vae',
    baseModel: 'SDXL',
    sizeBytes: 335_000_000,
    modifiedAt: '2026-12-01T00:00:00.000Z',
    previewUrl: null,
    tags: ['VAE'],
    triggerWords: [],
  },
  {
    id: 'demo-cn-depth',
    name: 'controlnet-depth-sdxl.safetensors',
    displayName: 'ControlNet Depth SDXL',
    relativePath: 'controlnet-depth-sdxl.safetensors',
    fileName: 'controlnet-depth-sdxl.safetensors',
    category: 'controlnet',
    baseModel: 'SDXL',
    sizeBytes: 2_500_000_000,
    modifiedAt: '2026-12-02T00:00:00.000Z',
    previewUrl: null,
    tags: ['Depth', 'ControlNet'],
    triggerWords: [],
  },
  {
    id: 'demo-emb-easyneg',
    name: 'EasyNegative.safetensors',
    displayName: 'EasyNegative',
    relativePath: 'EasyNegative.safetensors',
    fileName: 'EasyNegative.safetensors',
    category: 'embedding',
    baseModel: 'SD 1.5',
    sizeBytes: 24_000,
    modifiedAt: '2026-11-28T00:00:00.000Z',
    previewUrl: null,
    tags: ['Negative'],
    triggerWords: ['EasyNegative'],
  },
  {
    id: 'demo-up-ultrasharp',
    name: '4x-UltraSharp.pth',
    displayName: '4x-UltraSharp',
    relativePath: '4x-UltraSharp.pth',
    fileName: '4x-UltraSharp.pth',
    category: 'upscaler',
    baseModel: 'Universal',
    sizeBytes: 67_000_000,
    modifiedAt: '2026-11-20T00:00:00.000Z',
    previewUrl: null,
    tags: ['Upscaler', '4x'],
    triggerWords: [],
  },
];

export class ModelLibrary {
  private models: LocalModel[] = [];
  private previewPaths = new Map<string, string>();
  private favorites: Set<string>;
  private isDemoCatalog = false;

  constructor() {
    this.favorites = new Set(readJsonState<string[]>(FAVORITES_FILE, []));
  }

  refresh(dataDir: string): LocalModel[] {
    const scanned = scanStabilityMatrixModels(dataDir);
    if (scanned.models.length > 0) {
      this.models = scanned.models;
      this.previewPaths = scanned.previewPaths;
      this.isDemoCatalog = false;
    } else {
      this.models = DEMO_MODELS.map((m) => ({ ...m }));
      this.previewPaths = new Map();
      this.isDemoCatalog = true;
    }
    return this.list();
  }

  isUsingDemoCatalog(): boolean {
    return this.isDemoCatalog;
  }

  list(filter?: { category?: ModelCategory; search?: string; baseModel?: string }): LocalModel[] {
    let result = this.models.map((m) => ({
      ...m,
      favorite: this.favorites.has(m.id),
    }));

    if (filter?.category) {
      result = result.filter((m) => m.category === filter.category);
    }
    if (filter?.baseModel && filter.baseModel !== 'all') {
      const bm = filter.baseModel.toLowerCase();
      result = result.filter((m) => m.baseModel.toLowerCase() === bm);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      result = result.filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.fileName.toLowerCase().includes(q) ||
          m.baseModel.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q)) ||
          m.triggerWords.some((w) => w.toLowerCase().includes(q))
      );
    }

    return result;
  }

  getById(id: string): LocalModel | undefined {
    const found = this.models.find((m) => m.id === id);
    return found ? { ...found, favorite: this.favorites.has(found.id) } : undefined;
  }

  getPreviewPath(id: string): string | undefined {
    return this.previewPaths.get(id);
  }

  getCounts(): Record<ModelCategory, number> {
    const counts: Record<ModelCategory, number> = {
      checkpoint: 0,
      diffusion_model: 0,
      lora: 0,
      vae: 0,
      controlnet: 0,
      embedding: 0,
      upscaler: 0,
    };
    for (const m of this.models) {
      counts[m.category] = (counts[m.category] || 0) + 1;
    }
    return counts;
  }

  toggleFavorite(id: string): boolean {
    if (this.favorites.has(id)) {
      this.favorites.delete(id);
    } else {
      this.favorites.add(id);
    }
    writeJsonState(FAVORITES_FILE, Array.from(this.favorites));
    return this.favorites.has(id);
  }
}

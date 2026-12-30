import path from 'node:path';
import type {
  DownloadTargetFolder,
  HuggingFaceRepoFile,
  HuggingFaceRepoItem,
} from '@matrixhub/shared';

const WEIGHT_EXTENSIONS = new Set(['.safetensors', '.ckpt', '.pt', '.pth', '.gguf', '.bin', '.onnx']);
const REPO_ID_RE = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;

export function inferHfFileFolder(filePath: string, repoId = ''): DownloadTargetFolder {
  const combined = `${repoId} ${filePath}`.toLowerCase();
  if (combined.includes('lora') || combined.includes('locon') || combined.includes('lycoris')) {
    return 'Lora';
  }
  if (
    combined.includes('text_encoder') ||
    combined.includes('text-encoder') ||
    combined.includes('qwen_3') ||
    combined.includes('umt5') ||
    combined.includes('t5xxl') ||
    combined.includes('clip_') ||
    combined.includes('clip-')
  ) {
    return 'TextEncoders';
  }
  if (combined.includes('vae')) return 'VAE';
  if (combined.includes('controlnet')) return 'ControlNet';
  if (
    combined.includes('esrgan') ||
    combined.includes('ultrasharp') ||
    combined.includes('upscal') ||
    combined.includes('swinir')
  ) {
    return 'ESRGAN';
  }
  if (
    combined.includes('embedding') ||
    combined.includes('textual_inversion') ||
    combined.includes('textual-inversion')
  ) {
    return 'Embeddings';
  }
  if (
    combined.includes('diffusion_models') ||
    combined.includes('unet') ||
    combined.includes('anima') ||
    combined.includes('flux')
  ) {
    return 'DiffusionModels';
  }
  return 'StableDiffusion';
}

export interface HuggingFaceSearchParams {
  query?: string;
  filter?: string;
  sort?: 'downloads' | 'likes' | 'lastModified';
  limit?: number;
  hfToken?: string;
}

export async function searchHuggingFaceModels(
  params: HuggingFaceSearchParams
): Promise<{ items: HuggingFaceRepoItem[] }> {
  const url = new URL('https://huggingface.co/api/models');
  const limit = Math.min(48, Math.max(1, Number(params.limit) || 24));
  const query = (params.query || '').trim();
  const filter = (params.filter || 'all').toLowerCase();

  url.searchParams.set('limit', String(limit));
  url.searchParams.set('sort', params.sort || 'downloads');
  url.searchParams.set('direction', '-1');
  if (query) {
    url.searchParams.set('search', query);
  }

  if (filter === 'lora') {
    url.searchParams.append('filter', 'lora');
  } else if (filter === 'diffusers') {
    url.searchParams.append('filter', 'diffusers');
  } else if (filter === 'gguf') {
    url.searchParams.append('filter', 'gguf');
  } else if (filter === 'safetensors') {
    url.searchParams.append('filter', 'safetensors');
  } else if (!query) {
    // Default browse view: surface image generation safetensors models
    url.searchParams.set('pipeline_tag', 'text-to-image');
    url.searchParams.append('filter', 'safetensors');
  } else {
    // When user searches (e.g. "anima", "qwen", "vae"), keep filter broad
    url.searchParams.append('filter', 'safetensors');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'MatrixHub/1.2',
  };
  if (params.hfToken?.trim()) {
    headers.Authorization = `Bearer ${params.hfToken.trim()}`;
  }

  const res = await fetch(url.toString(), {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Hugging Face API error (${res.status}): ${errText.slice(0, 180) || res.statusText}`
    );
  }

  const rawList = (await res.json()) as Array<Record<string, unknown>>;
  const items: HuggingFaceRepoItem[] = (Array.isArray(rawList) ? rawList : []).map((raw) => {
    const id = String(raw.id ?? raw.modelId ?? '');
    const slashIdx = id.indexOf('/');
    return {
      id,
      author: slashIdx > 0 ? id.slice(0, slashIdx) : String(raw.author ?? ''),
      name: slashIdx > 0 ? id.slice(slashIdx + 1) : id,
      downloads: Number(raw.downloads ?? 0),
      likes: Number(raw.likes ?? 0),
      lastModified: typeof raw.lastModified === 'string' ? raw.lastModified : undefined,
      pipelineTag: typeof raw.pipeline_tag === 'string' ? raw.pipeline_tag : undefined,
      tags: Array.isArray(raw.tags)
        ? raw.tags.filter((t): t is string => typeof t === 'string').slice(0, 8)
        : [],
      gated: Boolean(raw.gated),
    };
  });

  return { items };
}

export async function getHuggingFaceRepoFiles(
  repoId: string,
  hfToken?: string
): Promise<{ repoId: string; files: HuggingFaceRepoFile[] }> {
  const cleaned = (repoId || '').trim();
  if (!REPO_ID_RE.test(cleaned)) {
    throw new Error('Invalid Hugging Face repository ID');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'MatrixHub/1.2',
  };
  if (hfToken?.trim()) {
    headers.Authorization = `Bearer ${hfToken.trim()}`;
  }

  const treeUrl = `https://huggingface.co/api/models/${cleaned}/tree/main?recursive=true`;
  let entries: Array<{ path: string; size: number }> = [];

  try {
    const res = await fetch(treeUrl, {
      headers,
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const json = (await res.json()) as Array<Record<string, unknown>>;
      if (Array.isArray(json)) {
        entries = json
          .filter((item) => item.type === 'file' && typeof item.path === 'string')
          .map((item) => ({
            path: String(item.path),
            size: Number(
              (item.lfs as Record<string, unknown> | undefined)?.size ?? item.size ?? 0
            ),
          }));
      }
    }
  } catch {
    // Fall back to model metadata siblings
  }

  if (entries.length === 0) {
    const metaRes = await fetch(`https://huggingface.co/api/models/${cleaned}`, {
      headers,
      signal: AbortSignal.timeout(12000),
    });
    if (!metaRes.ok) {
      throw new Error(`Hugging Face repo error (${metaRes.status})`);
    }
    const meta = (await metaRes.json()) as {
      siblings?: Array<{ rfilename?: string; size?: number; lfs?: { size?: number } }>;
    };
    entries = (meta.siblings || [])
      .filter((s): s is { rfilename: string; size?: number; lfs?: { size?: number } } =>
        Boolean(s.rfilename)
      )
      .map((s) => ({
        path: s.rfilename,
        size: Number(s.lfs?.size ?? s.size ?? 0),
      }));
  }

  const files: HuggingFaceRepoFile[] = entries
    .filter((entry) => {
      const ext = path.extname(entry.path).toLowerCase();
      return WEIGHT_EXTENSIONS.has(ext);
    })
    .map((entry) => {
      const encodedPath = entry.path.split('/').map(encodeURIComponent).join('/');
      return {
        path: entry.path,
        fileName: path.basename(entry.path),
        sizeBytes: entry.size,
        downloadUrl: `https://huggingface.co/${cleaned}/resolve/main/${encodedPath}`,
        suggestedFolder: inferHfFileFolder(entry.path, cleaned),
      };
    })
    .sort((a, b) => {
      const aSafe = a.fileName.toLowerCase().endsWith('.safetensors') ? 0 : 1;
      const bSafe = b.fileName.toLowerCase().endsWith('.safetensors') ? 0 : 1;
      if (aSafe !== bSafe) return aSafe - bSafe;
      return b.sizeBytes - a.sizeBytes;
    });

  return { repoId: cleaned, files };
}

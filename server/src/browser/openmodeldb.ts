import path from 'node:path';
import type { OpenModelDbDownloadLink, OpenModelDbItem } from '@matrixhub/shared';

const OPENMODELDB_BASE = 'https://openmodeldb.info';
const CACHE_TTL_MS = 10 * 60 * 1000;
const DIRECT_FILE_EXT_RE = /\.(pth|safetensors|onnx|pt|ckpt)$/i;

let cachedCatalog: { cachedAt: number; items: OpenModelDbItem[]; architectures: string[] } | null =
  null;

function toAbsoluteOpenModelDbUrl(raw?: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  try {
    return new URL(trimmed, `${OPENMODELDB_BASE}/`).toString();
  } catch {
    return null;
  }
}

function isPreferredDirectDownload(url: string): boolean {
  try {
    const u = new URL(url);
    const p = u.pathname.toLowerCase();
    if (DIRECT_FILE_EXT_RE.test(p)) return true;
    if (u.hostname.includes('huggingface.co') && p.includes('/resolve/')) return true;
    if (u.hostname.includes('github.com') && p.includes('/releases/download/')) return true;
    return false;
  } catch {
    return false;
  }
}

export function normalizeOpenModelDbCatalog(
  raw: Record<string, Record<string, unknown>>
): OpenModelDbItem[] {
  const items: OpenModelDbItem[] = [];

  for (const [id, entry] of Object.entries(raw || {})) {
    if (!entry || typeof entry !== 'object') continue;
    const rawAuthor = entry.author;
    const author = Array.isArray(rawAuthor)
      ? rawAuthor.filter((a): a is string => typeof a === 'string').join(', ')
      : typeof rawAuthor === 'string'
        ? rawAuthor
        : 'Community';

    const thumbObj = entry.thumbnail as Record<string, unknown> | undefined;
    const imagesArr = Array.isArray(entry.images)
      ? (entry.images as Array<Record<string, unknown>>)
      : [];
    const firstImg = imagesArr[0];
    const thumbnailUrl =
      toAbsoluteOpenModelDbUrl(thumbObj?.thumbnail) ||
      toAbsoluteOpenModelDbUrl(thumbObj?.SR) ||
      toAbsoluteOpenModelDbUrl(thumbObj?.url) ||
      toAbsoluteOpenModelDbUrl(firstImg?.thumbnail) ||
      toAbsoluteOpenModelDbUrl(firstImg?.SR) ||
      toAbsoluteOpenModelDbUrl(firstImg?.url);

    const resources = Array.isArray(entry.resources)
      ? (entry.resources as Array<Record<string, unknown>>)
      : [];
    const downloads: OpenModelDbDownloadLink[] = [];
    for (const res of resources) {
      const urls = Array.isArray(res.urls)
        ? res.urls.filter((u): u is string => typeof u === 'string' && u.startsWith('http'))
        : [];
      const sortedUrls = [...urls].sort((a, b) => {
        const aDirect = isPreferredDirectDownload(a) ? 0 : 1;
        const bDirect = isPreferredDirectDownload(b) ? 0 : 1;
        return aDirect - bDirect;
      });
      const chosenUrl = sortedUrls[0];
      if (!chosenUrl) continue;

      let fileName = '';
      try {
        fileName = decodeURIComponent(path.basename(new URL(chosenUrl).pathname));
      } catch {
        fileName = '';
      }
      if (!fileName || !DIRECT_FILE_EXT_RE.test(fileName)) {
        const ext = res.type === 'safetensors' ? '.safetensors' : '.pth';
        fileName = `${id.replace(/[^a-zA-Z0-9._-]/g, '_')}${ext}`;
      }

      downloads.push({
        fileName,
        url: chosenUrl,
        sizeBytes: Number(res.size ?? 0),
        sha256: typeof res.sha256 === 'string' ? res.sha256 : undefined,
        type: typeof res.type === 'string' ? res.type : undefined,
      });
    }

    if (downloads.length === 0) continue;

    // Sort direct model-file links first
    downloads.sort((a, b) => {
      const aDirect = isPreferredDirectDownload(a.url) ? 0 : 1;
      const bDirect = isPreferredDirectDownload(b.url) ? 0 : 1;
      return aDirect - bDirect;
    });

    items.push({
      id,
      name: String(entry.name ?? id),
      author,
      architecture: String(entry.architecture ?? 'Unknown'),
      scale: Number(entry.scale ?? 0),
      license: typeof entry.license === 'string' ? entry.license : undefined,
      description:
        typeof entry.description === 'string' ? entry.description.trim().slice(0, 420) : undefined,
      tags: Array.isArray(entry.tags)
        ? entry.tags.filter((t): t is string => typeof t === 'string').slice(0, 10)
        : [],
      date: typeof entry.date === 'string' ? entry.date : undefined,
      thumbnailUrl,
      downloads,
    });
  }

  items.sort((a, b) => {
    const dateCmp = (b.date || '').localeCompare(a.date || '');
    if (dateCmp !== 0) return dateCmp;
    return a.name.localeCompare(b.name);
  });

  return items;
}

async function loadOpenModelDbCatalog(): Promise<{
  items: OpenModelDbItem[];
  architectures: string[];
}> {
  if (cachedCatalog && Date.now() - cachedCatalog.cachedAt < CACHE_TTL_MS) {
    return { items: cachedCatalog.items, architectures: cachedCatalog.architectures };
  }

  const res = await fetch(`${OPENMODELDB_BASE}/api/v1/models.json`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'MatrixHub/1.2',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`OpenModelDB API error (${res.status})`);
  }

  const raw = (await res.json()) as Record<string, Record<string, unknown>>;
  const items = normalizeOpenModelDbCatalog(raw);
  const archSet = new Set<string>();
  for (const item of items) {
    if (item.architecture && item.architecture !== 'Unknown') archSet.add(item.architecture);
  }
  const architectures = Array.from(archSet).sort();

  cachedCatalog = {
    cachedAt: Date.now(),
    items,
    architectures,
  };
  return { items, architectures };
}

export interface OpenModelDbSearchParams {
  query?: string;
  scale?: string;
  arch?: string;
  page?: number;
  limit?: number;
}

export async function searchOpenModelDb(params: OpenModelDbSearchParams): Promise<{
  items: OpenModelDbItem[];
  total: number;
  page: number;
  totalPages: number;
  architectures: string[];
}> {
  const { items: allItems, architectures } = await loadOpenModelDbCatalog();
  const q = (params.query || '').trim().toLowerCase();
  const scale = params.scale && params.scale !== 'all' ? Number(params.scale) : 0;
  const arch = (params.arch || '').trim().toLowerCase();

  const filtered = allItems.filter((item) => {
    if (scale > 0 && item.scale !== scale) return false;
    if (arch && arch !== 'all' && !item.architecture.toLowerCase().includes(arch)) return false;
    if (q) {
      const hit =
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.architecture.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });

  const limit = Math.min(60, Math.max(1, Number(params.limit) || 24));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
  const start = (page - 1) * limit;

  return {
    items: filtered.slice(start, start + limit),
    total,
    page,
    totalPages,
    architectures,
  };
}

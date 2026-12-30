import type {
  CivArchiveMirror,
  CivArchiveModelDetails,
  CivArchiveModelFile,
  CivArchivePlatform,
  CivArchiveSearchItem,
  CivArchiveSearchResponse,
  DownloadTargetFolder,
} from '@matrixhub/shared';

const BASE_URL = 'https://civarchive.com';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SEARCH_CACHE_TTL_MS = 2 * 60 * 1000;
const DETAILS_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 64;

interface CacheEntry<T> {
  cachedAt: number;
  value: T;
}

let cachedBuildId: string | null = null;
let inflightBuildId: Promise<string> | null = null;
const searchCache = new Map<string, CacheEntry<CivArchiveSearchResponse>>();
const detailsCache = new Map<string, CacheEntry<CivArchiveModelDetails>>();

function setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.has(key)) map.delete(key);
  map.set(key, { cachedAt: Date.now(), value });
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
    else break;
  }
}

function getFreshCache<T>(map: Map<string, CacheEntry<T>>, key: string, ttlMs: number): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt >= ttlMs) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function parseUnixOrIsoDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw > 1e12 ? raw : raw * 1000).toISOString();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n)) {
        return new Date(n > 1e12 ? n : n * 1000).toISOString();
      }
    }
    const d = Date.parse(trimmed);
    if (!Number.isNaN(d)) return new Date(d).toISOString();
  }
  return null;
}

function extractShortLabel(urlStr?: string): string | undefined {
  if (!urlStr) return undefined;
  try {
    const uri = new URL(urlStr);
    const segments = uri.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return undefined;
    return segments.length >= 2 ? `${segments[0]}/${segments[1]}` : segments[0];
  } catch {
    return undefined;
  }
}

function stripHtml(html: unknown, maxLen = 600): string {
  if (typeof html !== 'string' || !html) return '';
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function inferCivArchiveFolder(
  modelType?: string,
  baseModel?: string
): DownloadTargetFolder {
  const t = (modelType || '').toLowerCase();
  const bm = (baseModel || '').toLowerCase();

  if (t.includes('checkpoint')) {
    if (bm.includes('anima')) return 'DiffusionModels';
    return 'StableDiffusion';
  }
  if (t.includes('diffusion') || t.includes('unet')) return 'DiffusionModels';
  if (t.includes('lora') || t.includes('locon') || t.includes('dora') || t.includes('lycoris')) {
    return 'Lora';
  }
  if (t.includes('vae')) return 'VAE';
  if (t.includes('textencoder') || t.includes('clip') || t.includes('encoder')) {
    return 'TextEncoders';
  }
  if (t.includes('controlnet')) return 'ControlNet';
  if (t.includes('textualinversion') || t.includes('embedding')) return 'Embeddings';
  if (t.includes('upscaler') || t.includes('esrgan')) return 'ESRGAN';
  if (bm.includes('anima') && !t) return 'DiffusionModels';
  return 'Lora';
}

export function buildCivArchiveDetailDataPath(inputUrl: string): string {
  const uri = new URL(inputUrl, BASE_URL);
  const cleanPath = uri.pathname.replace(/\/+$/, '');
  if (!cleanPath) {
    throw new Error('CivArchive URL did not contain a valid route path');
  }

  // Exact Next.js rewrite rules matching Stability Matrix's CivArchiveApiClient.cs:
  // 1. /{platform}/models/{id}/versions/{versionId}
  const platformDetailMatch = cleanPath.match(
    /^\/((?!models\/|sha256\/)[^/]+)\/models\/([^/]+)\/versions\/([^/]+)$/
  );
  if (platformDetailMatch) {
    const [, platform, modelId, versionId] = platformDetailMatch;
    return `/models/${modelId}.json?modelVersionId=${encodeURIComponent(versionId)}&platform=${encodeURIComponent(platform)}`;
  }

  // 2. /{platform}/models/{id}
  const platformModelMatch = cleanPath.match(/^\/((?!models\/|sha256\/)[^/]+)\/models\/([^/]+)$/);
  if (platformModelMatch) {
    const [, platform, modelId] = platformModelMatch;
    return `/models/${modelId}.json?platform=${encodeURIComponent(platform)}`;
  }

  // 3. /models/{id}/{slug}
  const slugMatch = cleanPath.match(/^\/models\/([^/]+)\/([^/?]+)$/);
  if (slugMatch) {
    const [, modelId] = slugMatch;
    return `/models/${modelId}.json${uri.search}`;
  }

  return `${cleanPath}.json${uri.search}`;
}

async function resolveBuildIdFromHome(): Promise<string> {
  const res = await fetch(`${BASE_URL}/`, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`CivArchive home request failed (${res.status})`);
  }
  const html = await res.text();
  const match = html.match(/"buildId":"([^"]+)"/);
  if (!match?.[1]) {
    throw new Error('Unable to resolve CivArchive buildId from page HTML');
  }
  return match[1];
}

async function getBuildId(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedBuildId) return cachedBuildId;
  if (inflightBuildId) return inflightBuildId;
  inflightBuildId = resolveBuildIdFromHome()
    .then((id) => {
      cachedBuildId = id;
      return id;
    })
    .finally(() => {
      inflightBuildId = null;
    });
  return inflightBuildId;
}

async function fetchNextData<T>(routeWithQuery: string, allowRefresh = true): Promise<T> {
  const buildId = await getBuildId(false);
  const url = `${BASE_URL}/_next/data/${buildId}${routeWithQuery}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (res.status === 404 && allowRefresh) {
    await getBuildId(true);
    return fetchNextData<T>(routeWithQuery, false);
  }
  if (!res.ok) {
    throw new Error(`CivArchive data request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

export interface CivArchiveSearchParams {
  query?: string;
  platform?: CivArchivePlatform;
  sort?: 'newest' | 'oldest' | 'top' | 'relevance' | 'deleted_newest' | 'deleted_oldest';
  rating?: 'all' | 'explicit' | 'safe';
  platformStatus?: 'all' | 'available' | 'deleted';
  kind?: 'all' | 'version' | 'user' | 'file' | 'model' | 'article';
  period?: 'week' | 'month' | 'quarter' | 'half' | 'year' | 'all';
  type?: string;
  baseModel?: string;
  page?: number;
}

export async function searchCivArchive(
  params: CivArchiveSearchParams
): Promise<CivArchiveSearchResponse> {
  const page = Math.max(1, Number(params.page) || 1);
  const qs = new URLSearchParams();
  qs.set('platform', params.platform || 'all');
  qs.set('sort', params.sort || 'newest');
  qs.set('rating', params.rating || 'safe');
  qs.set('platform_status', params.platformStatus || 'all');
  qs.set('kind', params.kind || 'all');
  qs.set('period', params.period || 'all');
  qs.set('page', String(page));

  if (params.query?.trim()) {
    qs.set('q', params.query.trim());
  }
  if (params.type && params.type !== 'all' && params.type !== 'All') {
    qs.set('type', params.type);
  }
  if (params.baseModel && params.baseModel !== 'all' && params.baseModel !== 'All') {
    qs.set('base_model', params.baseModel);
  }

  const routeWithQuery = `/search.json?${qs.toString()}`;
  const cached = getFreshCache(searchCache, routeWithQuery, SEARCH_CACHE_TTL_MS);
  if (cached) return cached;

  const payload = await fetchNextData<{
    pageProps?: {
      data?: {
        results?: Array<Record<string, unknown>>;
        total_hits?: number;
      };
      filterOptions?: {
        baseModels?: string[];
        modelTypes?: string[];
      };
    };
  }>(routeWithQuery);

  const pageProps = payload.pageProps;
  if (!pageProps) {
    throw new Error('CivArchive search response was missing pageProps');
  }

  const rawResults = Array.isArray(pageProps.data?.results) ? pageProps.data!.results : [];
  const results: CivArchiveSearchItem[] = rawResults.map((r) => ({
    id: String(r.id ?? ''),
    name: String(r.name ?? 'Untitled Model'),
    type: String(r.type ?? ''),
    kind: String(r.kind ?? 'version'),
    isNsfw: Boolean(r.is_nsfw),
    downloadCount: Number(r.download_count ?? 0),
    url: String(r.url ?? ''),
    baseModel: typeof r.base_model === 'string' ? r.base_model : undefined,
    imageUrl: typeof r.image_url === 'string' ? r.image_url : null,
    isDeleted: Boolean(r.is_deleted),
    createdAt: parseUnixOrIsoDate(r.created_at),
    username: typeof r.username === 'string' ? r.username : undefined,
    platform: typeof r.platform === 'string' ? r.platform : undefined,
    tags: Array.isArray(r.tags)
      ? r.tags.filter((t): t is string => typeof t === 'string').slice(0, 10)
      : [],
  }));

  const result: CivArchiveSearchResponse = {
    results,
    totalHits: Number(pageProps.data?.total_hits ?? results.length),
    page,
    filterOptions: {
      baseModels: Array.isArray(pageProps.filterOptions?.baseModels)
        ? pageProps.filterOptions!.baseModels.filter((b): b is string => typeof b === 'string')
        : [],
      modelTypes: Array.isArray(pageProps.filterOptions?.modelTypes)
        ? pageProps.filterOptions!.modelTypes.filter((t): t is string => typeof t === 'string')
        : [],
    },
  };

  setBoundedCache(searchCache, routeWithQuery, result);
  return result;
}

export async function getCivArchiveModelDetails(
  urlOrPath: string,
  depth = 0
): Promise<CivArchiveModelDetails> {
  if (!urlOrPath || !urlOrPath.trim()) {
    throw new Error('CivArchive model URL or path is required');
  }
  if (depth > 3) {
    throw new Error('CivArchive detail redirect loop detected');
  }

  const normalizedInput = urlOrPath.trim();
  const dataPath = buildCivArchiveDetailDataPath(normalizedInput);

  const cached = getFreshCache(detailsCache, dataPath, DETAILS_CACHE_TTL_MS);
  if (cached) return cached;

  // Handle /sha256/{hash} resolution first
  if (dataPath.startsWith('/sha256/')) {
    const shaPayload = await fetchNextData<{
      pageProps?: {
        models?: Array<{
          version?: { href?: string };
          versions?: Array<{ href?: string; url?: string }>;
        }>;
      };
    }>(dataPath);
    const firstModel = shaPayload.pageProps?.models?.[0];
    const resolvedHref =
      firstModel?.version?.href ||
      firstModel?.versions?.[0]?.href ||
      firstModel?.versions?.[0]?.url;
    if (!resolvedHref) {
      throw new Error('No archived model found for this SHA256 hash');
    }
    const details = await getCivArchiveModelDetails(resolvedHref, depth + 1);
    setBoundedCache(detailsCache, dataPath, details);
    return details;
  }

  const payload = await fetchNextData<{
    pageProps?: {
      model?: Record<string, unknown>;
      version?: Record<string, unknown>;
      platform?: string;
      platform_name?: string;
      __N_REDIRECT?: string;
    };
  }>(dataPath);

  const pageProps = payload.pageProps;
  if (!pageProps) {
    throw new Error('CivArchive detail response was missing pageProps');
  }

  if (!pageProps.model && pageProps.__N_REDIRECT) {
    const redirectPath = buildCivArchiveDetailDataPath(pageProps.__N_REDIRECT);
    if (redirectPath !== dataPath) {
      const redirected = await getCivArchiveModelDetails(pageProps.__N_REDIRECT, depth + 1);
      setBoundedCache(detailsCache, dataPath, redirected);
      return redirected;
    }
  }

  const rawModel = pageProps.model;
  if (!rawModel) {
    throw new Error('CivArchive detail response was missing model data');
  }

  const rawVersion =
    pageProps.version || (rawModel.version as Record<string, unknown> | undefined);

  const rawVersions = Array.isArray(rawModel.versions)
    ? (rawModel.versions as Array<Record<string, unknown>>)
    : [];

  const versions = rawVersions
    .map((v) => ({
      id: String(v.id ?? ''),
      name: String(v.name ?? 'Default'),
      href: String(v.url ?? v.href ?? ''),
    }))
    .filter((v) => Boolean(v.href));

  let version: CivArchiveModelDetails['version'] | undefined;
  if (rawVersion) {
    const rawFiles = Array.isArray(rawVersion.files)
      ? (rawVersion.files as Array<Record<string, unknown>>)
      : [];
    const files: CivArchiveModelFile[] = rawFiles.map((f) => {
      const rawMirrors = Array.isArray(f.mirrors)
        ? (f.mirrors as Array<Record<string, unknown>>)
        : [];
      const mirrors: CivArchiveMirror[] = rawMirrors
        .filter((m) => typeof m.url === 'string' && m.url.trim().length > 0)
        .map((m) => {
          const mUrl = String(m.url);
          return {
            filename: typeof m.filename === 'string' ? m.filename : undefined,
            url: mUrl,
            source: typeof m.source === 'string' ? m.source : 'mirror',
            shortLabel: extractShortLabel(mUrl),
            isDeleted: Boolean(m.deleted_at),
            isGated: Boolean(m.is_gated),
            isPaid: Boolean(m.is_paid),
          };
        });

      const downloadUrl =
        typeof f.download_url === 'string' && f.download_url.startsWith('http')
          ? f.download_url
          : undefined;

      return {
        name: String(f.name ?? 'model.safetensors'),
        sizeKb: Number(f.size_kb ?? f.sizeKB ?? 0),
        downloadUrl,
        sha256: typeof f.sha256 === 'string' ? f.sha256 : undefined,
        isPrimary: Boolean(f.is_primary),
        mirrors,
      };
    });

    const rawImages = Array.isArray(rawVersion.images)
      ? (rawVersion.images as Array<Record<string, unknown>>)
      : [];
    const images = rawImages
      .map((im) => ({
        url: typeof im.url === 'string' ? im.url : typeof im.link === 'string' ? im.link : '',
      }))
      .filter((im) => im.url.startsWith('http'));

    const rawTrained =
      rawVersion.trained_words ?? rawVersion.trainedWords ?? [];
    const trainedWords = Array.isArray(rawTrained)
      ? rawTrained.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : [];

    version = {
      id: String(rawVersion.id ?? ''),
      name: String(rawVersion.name ?? 'Default'),
      baseModel: String(rawVersion.base_model ?? rawVersion.baseModel ?? 'Unknown'),
      trainedWords,
      description: stripHtml(rawVersion.description, 400),
      files,
      images,
    };
  }

  const sourceUrl = new URL(normalizedInput, BASE_URL).toString();

  const details: CivArchiveModelDetails = {
    id: String(rawModel.id ?? ''),
    name: String(rawModel.name ?? 'Untitled Model'),
    type: String(rawModel.type ?? 'LORA'),
    description: stripHtml(rawModel.description, 600),
    username:
      typeof rawModel.creator_username === 'string'
        ? rawModel.creator_username
        : typeof rawModel.username === 'string'
          ? rawModel.username
          : undefined,
    platform:
      typeof pageProps.platform === 'string'
        ? pageProps.platform
        : typeof rawModel.platform === 'string'
          ? rawModel.platform
          : undefined,
    platformName:
      typeof pageProps.platform_name === 'string'
        ? pageProps.platform_name
        : typeof rawModel.platform_name === 'string'
          ? rawModel.platform_name
          : undefined,
    isNsfw: Boolean(rawModel.is_nsfw),
    downloadCount: Number(rawModel.download_count ?? 0),
    tags: Array.isArray(rawModel.tags)
      ? rawModel.tags.filter((t): t is string => typeof t === 'string').slice(0, 12)
      : [],
    versions,
    version,
    sourceUrl,
  };

  setBoundedCache(detailsCache, dataPath, details);
  return details;
}

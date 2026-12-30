import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  CivArchiveModelDetails,
  CivArchivePlatform,
  CivArchiveSearchItem,
  DownloadTargetFolder,
} from '@matrixhub/shared';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

const PLATFORM_OPTIONS: Array<{ value: CivArchivePlatform; label: string }> = [
  { value: 'all', label: 'All Platforms' },
  { value: 'tensorart', label: 'TensorArt' },
  { value: 'civitai', label: 'CivitAI' },
  { value: 'seaart', label: 'SeaArt' },
  { value: 'pixai', label: 'PixAI' },
  { value: 'shakker', label: 'Shakker' },
  { value: 'yodayo', label: 'Yodayo' },
  { value: 'moescape', label: 'Moescape' },
  { value: 'huggingface', label: 'HuggingFace' },
  { value: 'modelscope', label: 'ModelScope' },
  { value: 'civision', label: 'Civision' },
  { value: 'tungsten', label: 'Tungsten' },
];

const SORT_OPTIONS: Array<{
  value: 'newest' | 'top' | 'relevance' | 'oldest' | 'deleted_newest';
  label: string;
}> = [
  { value: 'newest', label: 'Newest' },
  { value: 'top', label: 'Top' },
  { value: 'relevance', label: 'Relevance' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'deleted_newest', label: 'Deleted (Newest)' },
];

const PERIOD_OPTIONS: Array<{
  value: 'all' | 'week' | 'month' | 'quarter' | 'half' | 'year';
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'half', label: '6 Months' },
  { value: 'year', label: 'Year' },
];

const FOLDER_OPTIONS: DownloadTargetFolder[] = [
  'StableDiffusion',
  'DiffusionModels',
  'Lora',
  'VAE',
  'TextEncoders',
  'ControlNet',
  'Embeddings',
  'ESRGAN',
];

function inferFolder(modelType?: string, baseModel?: string): DownloadTargetFolder {
  const t = (modelType || '').toLowerCase();
  const bm = (baseModel || '').toLowerCase();
  if (t.includes('checkpoint')) {
    return bm.includes('anima') ? 'DiffusionModels' : 'StableDiffusion';
  }
  if (t.includes('diffusion') || t.includes('unet')) return 'DiffusionModels';
  if (t.includes('lora') || t.includes('locon') || t.includes('dora')) return 'Lora';
  if (t.includes('vae')) return 'VAE';
  if (t.includes('controlnet')) return 'ControlNet';
  if (t.includes('textualinversion') || t.includes('embedding')) return 'Embeddings';
  if (t.includes('upscaler') || t.includes('esrgan')) return 'ESRGAN';
  return 'Lora';
}

function formatKb(kb: number): string {
  if (!kb || kb < 1) return '—';
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(0)} MB`;
  return `${Math.round(kb)} KB`;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const CivArchiveBrowser: React.FC = () => {
  const { lang, privacyBlur, downloads, showToast } = useAppStore();
  const t = getT(lang);

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState<CivArchivePlatform>('all');
  const [sort, setSort] = useState<'newest' | 'top' | 'relevance' | 'oldest' | 'deleted_newest'>(
    'newest'
  );
  const [period, setPeriod] = useState<'all' | 'week' | 'month' | 'quarter' | 'half' | 'year'>(
    'all'
  );
  const [rating, setRating] = useState<'safe' | 'all' | 'explicit'>('safe');
  const [platformStatus, setPlatformStatus] = useState<'all' | 'available' | 'deleted'>('all');
  const [modelType, setModelType] = useState('all');
  const [baseModel, setBaseModel] = useState('all');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<CivArchiveSearchItem[]>([]);
  const [totalHits, setTotalHits] = useState(0);
  const [typeOptions, setTypeOptions] = useState<string[]>([
    'Checkpoint',
    'LORA',
    'VAE',
    'Controlnet',
    'TextualInversion',
  ]);
  const [baseOptions, setBaseOptions] = useState<string[]>([
    'Illustrious',
    'Anima',
    'Pony',
    'SDXL 1.0',
    'Flux.1 D',
    'SD 1.5',
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [details, setDetails] = useState<CivArchiveModelDetails | null>(null);
  const [targetFolder, setTargetFolder] = useState<DownloadTargetFolder>('Lora');
  const [startingUrl, setStartingUrl] = useState<string | null>(null);

  const fetchResults = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.searchCivArchive({
        q: query || undefined,
        platform,
        sort,
        period,
        rating,
        platformStatus,
        type: modelType !== 'all' ? modelType : undefined,
        baseModel: baseModel !== 'all' ? baseModel : undefined,
        page,
      });
      setItems(res.results);
      setTotalHits(res.totalHits);
      if (res.filterOptions.modelTypes.length > 0) {
        setTypeOptions(res.filterOptions.modelTypes);
      }
      if (res.filterOptions.baseModels.length > 0) {
        setBaseOptions(res.filterOptions.baseModels);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search CivArchive');
    } finally {
      setLoading(false);
    }
  }, [query, platform, sort, period, rating, platformStatus, modelType, baseModel, page]);

  useEffect(() => {
    void fetchResults();
  }, [fetchResults]);

  const openDetails = async (url: string) => {
    setModalOpen(true);
    setDetailsLoading(true);
    setDetailsError('');
    setDetails(null);
    try {
      const d = await api.getCivArchiveDetails(url);
      setDetails(d);
      setTargetFolder(inferFolder(d.type, d.version?.baseModel));
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : 'Failed to load model details');
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    if (/^https?:\/\/(www\.)?civarchive\.com\//i.test(trimmed)) {
      void openDetails(trimmed);
      return;
    }
    setPage(1);
    setQuery(trimmed);
  };

  const handleStartMirrorDownload = async (
    url: string,
    fileName: string | undefined,
    sizeKb?: number,
    sha256?: string
  ) => {
    if (!details) return;
    setStartingUrl(url);
    try {
      const res = await api.startGenericDownload({
        source: 'civarchive',
        modelName: details.name,
        versionName: details.version?.name || 'Default',
        fileName,
        downloadUrl: url,
        targetFolder,
        baseModel: details.version?.baseModel || 'Unknown',
        modelType: details.type,
        trainedWords: details.version?.trainedWords || [],
        tags: details.tags,
        description: details.description,
        creator: details.username || details.platformName || details.platform || 'CivArchive',
        sha256,
        previewUrl: details.version?.images?.[0]?.url || null,
        sourceUrl: details.sourceUrl,
        sizeBytes: sizeKb && sizeKb > 1 ? Math.round(sizeKb * 1024) : undefined,
        externalModelId: details.id,
        externalVersionId: details.version?.id,
      });
      useAppStore.setState((s) => ({
        downloads: [res.download, ...s.downloads.filter((d) => d.id !== res.download.id)],
      }));
      showToast(
        lang === 'zh-TW'
          ? `開始下載至 ${targetFolder}：${res.download.fileName}`
          : `Downloading to ${targetFolder}: ${res.download.fileName}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setStartingUrl(null);
    }
  };

  const getUrlTask = (url: string) => downloads.find((d) => d.sourceKey === url);

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={t.civarchivePlaceholder}
            className="h-10 w-full rounded-xl border border-white/10 bg-[#1B1C20] pl-9 pr-8 text-xs text-white placeholder-gray-500 outline-none focus:border-white/25"
          />
          {queryInput && (
            <button
              type="button"
              onClick={() => {
                setQueryInput('');
                setQuery('');
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="h-10 shrink-0 rounded-xl bg-th-gradient px-5 text-xs font-semibold text-white hover:bg-th-gradient-hover"
        >
          Search
        </button>
      </form>

      {/* Filters Row (Matches Stability Matrix CivArchive Tab) */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t.platformLabel}
          value={platform}
          onChange={(e) => {
            setPlatform(e.target.value as CivArchivePlatform);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-th-teal/40 bg-[#161E22] px-2.5 text-xs font-medium text-th-teal outline-none"
        >
          {PLATFORM_OPTIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {t.platformLabel}: {p.label}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as typeof sort);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          value={period}
          onChange={(e) => {
            setPeriod(e.target.value as typeof period);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          {PERIOD_OPTIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {t.periodLabel}: {p.label}
            </option>
          ))}
        </select>

        <select
          value={rating}
          onChange={(e) => {
            setRating(e.target.value as typeof rating);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          <option value="safe">{t.ratingLabel}: Safe</option>
          <option value="all">{t.ratingLabel}: All</option>
          <option value="explicit">{t.ratingLabel}: Explicit</option>
        </select>

        <select
          value={platformStatus}
          onChange={(e) => {
            setPlatformStatus(e.target.value as typeof platformStatus);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          <option value="all">{t.statusLabel}: All</option>
          <option value="available">{t.statusLabel}: Available</option>
          <option value="deleted">{t.statusLabel}: Deleted</option>
        </select>

        <select
          value={modelType}
          onChange={(e) => {
            setModelType(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          <option value="all">Type: All</option>
          {typeOptions.map((tp) => (
            <option key={tp} value={tp}>
              {tp}
            </option>
          ))}
        </select>

        <select
          value={baseModel}
          onChange={(e) => {
            setBaseModel(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          <option value="all">{t.baseAll}</option>
          {baseOptions.map((bm) => (
            <option key={bm} value={bm}>
              {bm}
            </option>
          ))}
        </select>
      </div>

      {totalHits > 0 && (
        <div className="text-[11px] text-gray-400 tabular-nums">
          Page {page} · Showing {items.length} of {totalHits} results
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Results Grid */}
      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center py-20 text-xs text-gray-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-th-teal" />
          Loading CivArchive...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center text-xs text-gray-400">
          {t.noModelsFound}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((item) => (
            <div
              key={`${item.platform}-${item.id}-${item.url}`}
              onClick={() => void openDetails(item.url)}
              className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#1B1C20] transition hover:-translate-y-0.5 hover:border-white/25"
            >
              <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#141518]">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    loading="lazy"
                    className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                      privacyBlur ? 'scale-110 blur-xl' : ''
                    }`}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#232531] to-[#111214] font-mono text-[10px] text-white/30">
                    {item.baseModel || item.type || 'MODEL'}
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/80 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#111214] via-[#111214]/85 to-transparent" />

                <div className="absolute left-2 top-2 flex max-w-[90%] flex-wrap items-center gap-1">
                  <span className="truncate rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-gray-100 backdrop-blur-md">
                    <span className="text-th-teal">{(item.type || 'MODEL').toUpperCase()}</span>
                    {item.baseModel && (
                      <>
                        <span className="mx-1 text-white/30">|</span>
                        <span>{item.baseModel}</span>
                      </>
                    )}
                  </span>
                  {item.isDeleted && (
                    <span className="rounded-md bg-red-500/80 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                      {t.deletedBadge}
                    </span>
                  )}
                </div>

                <div className="absolute inset-x-0 bottom-0 p-2.5">
                  <div className="truncate text-xs font-semibold text-white">{item.name}</div>
                  <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-gray-400 tabular-nums">
                    <span className="truncate rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] lowercase text-gray-200">
                      {item.platform || 'archive'}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5">
                      <Download className="h-2.5 w-2.5" />
                      {formatCompact(item.downloadCount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {items.length > 0 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="flex items-center gap-1 rounded-full border border-white/10 bg-[#1B1C20] px-4 py-1.5 text-xs text-gray-200 hover:bg-[#25272E] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> {t.prevPage}
          </button>
          <span className="text-xs text-gray-400 tabular-nums">Page {page}</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={loading || items.length < 10}
            className="flex items-center gap-1 rounded-full border border-white/10 bg-[#1B1C20] px-4 py-1.5 text-xs text-gray-200 hover:bg-[#25272E] disabled:opacity-40"
          >
            {t.nextPage} <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Details & Mirror Download Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {details && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-th-orange">
                      {details.type}
                    </span>
                    {details.version?.baseModel && (
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-th-teal">
                        {details.version.baseModel}
                      </span>
                    )}
                    {details.platform && (
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] lowercase text-gray-200">
                        {details.platformName || details.platform}
                      </span>
                    )}
                  </div>
                )}
                <h2 className="mt-2 text-lg font-bold text-white">
                  {details?.name || 'CivArchive'}
                </h2>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailsLoading && (
              <div className="flex items-center justify-center py-12 text-xs text-gray-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-th-teal" />
                Loading metadata &amp; mirrors...
              </div>
            )}

            {detailsError && (
              <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {detailsError}
              </div>
            )}

            {!detailsLoading && details && (
              <div className="mt-3 space-y-4">
                {details.version?.images?.[0]?.url && (
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-[#111214]">
                    <img
                      src={details.version.images[0].url}
                      alt={details.name}
                      className={`max-h-60 w-full object-contain ${privacyBlur ? 'blur-xl' : ''}`}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {details.versions.length > 0 && (
                    <div>
                      <label className="text-[11px] font-medium text-gray-400">
                        {t.selectVersion}
                      </label>
                      <select
                        value={details.versions.find((v) => v.id === details.version?.id)?.href || ''}
                        onChange={(e) => {
                          if (e.target.value) void openDetails(e.target.value);
                        }}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white outline-none"
                      >
                        {details.versions.map((v) => (
                          <option key={`${v.id}-${v.href}`} value={v.href}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-medium text-gray-400">
                      {t.targetFolder}
                    </label>
                    <select
                      value={targetFolder}
                      onChange={(e) => setTargetFolder(e.target.value as DownloadTargetFolder)}
                      className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white outline-none"
                    >
                      {FOLDER_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          Models/{f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {details.description && (
                  <p className="text-xs leading-relaxed text-gray-300">{details.description}</p>
                )}

                {details.version && details.version.trainedWords.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#111214] p-3">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-gray-300">
                      <Tag className="h-3.5 w-3.5 text-th-teal" /> {t.triggerWords}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {details.version.trainedWords.slice(0, 12).map((w) => (
                        <span
                          key={w}
                          className="rounded-md bg-[#1D1E23] px-2 py-0.5 text-[11px] text-gray-200"
                        >
                          {w}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Files & Mirrors */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-white">{t.mirrors}</div>
                  {!details.version?.files.length ? (
                    <div className="rounded-xl border border-white/10 bg-[#111214] p-3 text-xs text-gray-400">
                      {t.noMirrorsAvailable}
                    </div>
                  ) : (
                    details.version.files.map((file, idx) => (
                      <div
                        key={`${file.name}-${idx}`}
                        className="space-y-2 rounded-xl border border-white/10 bg-[#111214] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 truncate font-mono text-xs text-white">
                            {file.name}
                          </div>
                          <span className="shrink-0 text-[10px] text-gray-400 tabular-nums">
                            {formatKb(file.sizeKb)}
                          </span>
                        </div>

                        {file.downloadUrl && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#18191D] px-2.5 py-2 text-xs">
                            <span className="truncate font-mono text-[11px] text-gray-200">
                              Primary ({details.platform || 'source'})
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <a
                                href={file.downloadUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg p-1 text-gray-400 hover:text-white"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                              {(() => {
                                const task = getUrlTask(file.downloadUrl);
                                if (task?.status === 'completed') {
                                  return (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                                      <CheckCircle2 className="h-3 w-3" /> {t.downloaded}
                                    </span>
                                  );
                                }
                                return (
                                  <button
                                    disabled={
                                      startingUrl === file.downloadUrl ||
                                      task?.status === 'downloading'
                                    }
                                    onClick={() =>
                                      void handleStartMirrorDownload(
                                        file.downloadUrl!,
                                        file.name,
                                        file.sizeKb,
                                        file.sha256
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-full bg-th-gradient px-3 py-1 text-[10px] font-semibold text-white disabled:opacity-50"
                                  >
                                    {task?.status === 'downloading' ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="h-3 w-3" />
                                    )}
                                    <span>
                                      {task?.status === 'downloading'
                                        ? `${Math.round(task.progress * 100)}%`
                                        : 'Download'}
                                    </span>
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        )}

                        {file.mirrors.length === 0 && !file.downloadUrl && (
                          <div className="text-[11px] text-gray-500">{t.noMirrorsAvailable}</div>
                        )}

                        {file.mirrors.map((mirror, mIdx) => {
                          const task = getUrlTask(mirror.url);
                          const disabled =
                            mirror.isDeleted ||
                            mirror.isPaid ||
                            startingUrl === mirror.url ||
                            task?.status === 'downloading';
                          return (
                            <div
                              key={`${mirror.url}-${mIdx}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#18191D] px-2.5 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-th-teal">
                                  {mirror.source}
                                </span>
                                <span className="truncate font-mono text-[10px] text-gray-300">
                                  {mirror.shortLabel || mirror.filename || mirror.url}
                                </span>
                                {mirror.isDeleted && (
                                  <span className="shrink-0 rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] text-red-300">
                                    {t.deletedBadge}
                                  </span>
                                )}
                                {mirror.isGated && (
                                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                                    {t.gatedBadge}
                                  </span>
                                )}
                                {mirror.isPaid && (
                                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                                    {t.paidBadge}
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <a
                                  href={mirror.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-lg p-1 text-gray-400 hover:text-white"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                                {task?.status === 'completed' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                                    <CheckCircle2 className="h-3 w-3" /> {t.downloaded}
                                  </span>
                                ) : (
                                  <button
                                    disabled={disabled}
                                    onClick={() =>
                                      void handleStartMirrorDownload(
                                        mirror.url,
                                        mirror.filename || file.name,
                                        file.sizeKb,
                                        file.sha256
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-full bg-th-gradient px-3 py-1 text-[10px] font-semibold text-white disabled:opacity-40"
                                  >
                                    {task?.status === 'downloading' ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Download className="h-3 w-3" />
                                    )}
                                    <span>
                                      {task?.status === 'downloading'
                                        ? `${Math.round(task.progress * 100)}%`
                                        : 'Download'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>

                <div className="flex justify-start border-t border-white/10 pt-3">
                  <a
                    href={details.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs text-gray-300 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open on CivArchive
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

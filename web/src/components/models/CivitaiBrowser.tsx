import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Search,
  Sparkles,
  Tag,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { CivitaiModelResult, CivitaiModelVersion } from '@matrixhub/shared';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

const TYPE_OPTIONS = ['All', 'Checkpoint', 'LORA', 'VAE', 'Controlnet', 'TextualInversion'];
const BASE_OPTIONS = ['All', 'Illustrious', 'Pony', 'Anima', 'SDXL 1.0', 'Flux.1 D', 'SD 1.5'];
const SORT_OPTIONS: Array<'Most Downloaded' | 'Highest Rated' | 'Newest'> = [
  'Most Downloaded',
  'Highest Rated',
  'Newest',
];

function formatKb(kb: number): string {
  if (!kb) return '—';
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(0)} MB`;
  return `${Math.round(kb)} KB`;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const CivitaiBrowser: React.FC<{ hideDownloadQueue?: boolean }> = ({
  hideDownloadQueue = false,
}) => {
  const { lang, privacyBlur, downloads, showToast } = useAppStore();
  const t = getT(lang);

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [modelType, setModelType] = useState('All');
  const [baseModel, setBaseModel] = useState('All');
  const [sort, setSort] = useState<'Most Downloaded' | 'Highest Rated' | 'Newest'>('Most Downloaded');
  const [nsfw, setNsfw] = useState(false);

  const [items, setItems] = useState<CivitaiModelResult[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [activeModel, setActiveModel] = useState<CivitaiModelResult | null>(null);
  const [activeVersion, setActiveVersion] = useState<CivitaiModelVersion | null>(null);
  const [startingDownload, setStartingDownload] = useState(false);

  const fetchResults = useCallback(
    async (cursor?: string, append = false) => {
      setLoading(true);
      setError('');
      try {
        const res = await api.searchCivitai({
          query: query || undefined,
          type: modelType,
          baseModel,
          sort,
          nsfw,
          limit: 20,
          cursor,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setNextCursor(res.nextCursor);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to search Civitai');
      } finally {
        setLoading(false);
      }
    },
    [query, modelType, baseModel, sort, nsfw]
  );

  useEffect(() => {
    void fetchResults(undefined, false);
  }, [fetchResults]);

  useEffect(() => {
    void api
      .listDownloads()
      .then((res) => {
        if (res.downloads.length > 0) {
          useAppStore.setState({ downloads: res.downloads });
        }
      })
      .catch(() => {});
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setQuery(queryInput.trim());
  };

  const handleDownload = async (model: CivitaiModelResult, version: CivitaiModelVersion) => {
    setStartingDownload(true);
    try {
      const res = await api.startDownload(model, version);
      useAppStore.setState((s) => ({
        downloads: [res.download, ...s.downloads.filter((d) => d.id !== res.download.id)],
      }));
      showToast(
        lang === 'zh-TW'
          ? `開始下載：${version.fileName}`
          : `Downloading ${version.fileName} to Stability Matrix`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setStartingDownload(false);
    }
  };

  const activeDownloads = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'failed'
  );

  const getVersionTask = (versionId: number) =>
    downloads.find((d) => d.versionId === versionId);

  return (
    <div className="space-y-4">
      {/* Live Download Queue Strip */}
      {!hideDownloadQueue && activeDownloads.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-th-teal/30 bg-[#161E22] p-3">
          <div className="text-xs font-semibold text-th-teal">{t.activeDownloads}</div>
          {activeDownloads.map((dl) => (
            <div key={dl.id} className="space-y-1.5 rounded-xl bg-[#111214]/90 p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-white">
                    {dl.modelName} · {dl.versionName}
                  </div>
                  <div className="truncate font-mono text-[10px] text-gray-400">
                    {dl.fileName}
                    {dl.status === 'downloading' && dl.totalBytes > 0
                      ? ` · ${(dl.downloadedBytes / (1024 * 1024)).toFixed(1)} / ${(dl.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                      : ''}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {dl.status === 'downloading' ? (
                    <>
                      <span className="font-mono text-[11px] font-semibold text-th-teal tabular-nums">
                        {Math.round(dl.progress * 100)}%
                      </span>
                      <button
                        onClick={() => void api.cancelDownload(dl.id)}
                        className="rounded-lg bg-red-500/20 px-2 py-1 text-[10px] text-red-300"
                      >
                        {t.cancel}
                      </button>
                    </>
                  ) : (
                    <span className="max-w-[200px] truncate text-[10px] text-red-300">
                      {dl.error || 'Failed'}
                    </span>
                  )}
                </div>
              </div>
              {dl.status === 'downloading' && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-th-gradient transition-all duration-200"
                    style={{ width: `${Math.max(4, Math.round(dl.progress * 100))}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Search Bar & Filters */}
      <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={t.browserSearchPlaceholder}
            className="h-10 w-full rounded-xl border border-white/10 bg-[#1B1C20] pl-9 pr-8 text-xs text-white placeholder-gray-500 outline-none focus:border-white/25"
          />
          {queryInput && (
            <button
              type="button"
              onClick={() => {
                setQueryInput('');
                setQuery('');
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

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
          {TYPE_OPTIONS.map((tp) => (
            <button
              key={tp}
              onClick={() => setModelType(tp)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                modelType === tp
                  ? 'bg-white text-[#111214]'
                  : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E]'
              }`}
            >
              {tp === 'All' ? t.all : tp === 'TextualInversion' ? 'Embedding' : tp}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={baseModel}
            onChange={(e) => setBaseModel(e.target.value)}
            className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
          >
            {BASE_OPTIONS.map((bm) => (
              <option key={bm} value={bm}>
                {bm === 'All' ? t.baseAll : bm}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
          >
            {SORT_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={nsfw}
              onChange={(e) => setNsfw(e.target.checked)}
              className="accent-th-accent"
            />
            <span>{t.nsfwFilter}</span>
          </label>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Results Grid */}
      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center py-20 text-xs text-gray-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-th-teal" />
          Loading Civitai models...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center text-xs text-gray-400">
          {t.noModelsFound}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((m) => {
            const ver = m.versions[0];
            return (
              <div
                key={m.id}
                onClick={() => {
                  setActiveModel(m);
                  setActiveVersion(ver);
                }}
                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#1B1C20] transition hover:-translate-y-0.5 hover:border-white/25"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#141518]">
                  {ver?.previewUrl ? (
                    <img
                      src={ver.previewUrl}
                      alt={m.name}
                      loading="lazy"
                      className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                        privacyBlur || (m.nsfw && privacyBlur) ? 'scale-110 blur-xl' : ''
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2B1B2E] to-[#111214] font-mono text-[10px] text-white/30">
                      {ver?.baseModel}
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/75 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#111214] via-[#111214]/80 to-transparent" />

                  <div className="absolute left-2 top-2 max-w-[85%] truncate rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-gray-100 backdrop-blur-md">
                    <span className={m.type === 'LORA' ? 'text-th-teal' : 'text-th-orange'}>
                      {m.type.toUpperCase()}
                    </span>
                    <span className="mx-1 text-white/30">|</span>
                    <span>{ver?.baseModel}</span>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 p-2.5">
                    <div className="truncate text-xs font-semibold text-white">{m.name}</div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-gray-400 tabular-nums">
                      <span className="truncate pr-1">{m.creator}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="inline-flex items-center gap-0.5">
                          <Download className="h-2.5 w-2.5" />
                          {formatCompact(m.stats.downloadCount)}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <ThumbsUp className="h-2.5 w-2.5" />
                          {formatCompact(m.stats.thumbsUpCount)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Load More Pagination */}
      {nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            onClick={() => void fetchResults(nextCursor, true)}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1C20] px-5 py-2 text-xs font-medium text-gray-200 hover:bg-[#25272E] disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-th-teal" />}
            <span>Load More</span>
          </button>
        </div>
      )}

      {/* Version & Download Drawer */}
      {activeModel && activeVersion && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setActiveModel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-th-orange">
                    {activeModel.type}
                  </span>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-th-teal">
                    {activeVersion.baseModel}
                  </span>
                  <span className="text-[11px] text-gray-400">by {activeModel.creator}</span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-white">{activeModel.name}</h2>
              </div>
              <button
                onClick={() => setActiveModel(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {activeVersion.previewUrl && (
              <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#111214]">
                <img
                  src={activeVersion.previewUrl}
                  alt={activeModel.name}
                  className={`max-h-60 w-full object-contain ${privacyBlur ? 'blur-xl' : ''}`}
                />
              </div>
            )}

            {/* Version Selector */}
            <div className="mt-4">
              <label className="text-[11px] font-medium text-gray-400">{t.selectVersion}</label>
              <select
                value={activeVersion.id}
                onChange={(e) => {
                  const found = activeModel.versions.find((v) => v.id === Number(e.target.value));
                  if (found) setActiveVersion(found);
                }}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white outline-none"
              >
                {activeModel.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.baseModel} · {formatKb(v.sizeKb)}
                  </option>
                ))}
              </select>
              <div className="mt-1.5 truncate font-mono text-[10px] text-gray-500">
                {activeVersion.fileName} ({formatKb(activeVersion.sizeKb)})
              </div>
            </div>

            {activeModel.description && (
              <p className="mt-3 text-xs leading-relaxed text-gray-300">
                {activeModel.description}
              </p>
            )}

            {activeVersion.trainedWords.length > 0 && (
              <div className="mt-3 rounded-xl border border-white/10 bg-[#111214] p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-gray-300">
                  <Tag className="h-3.5 w-3.5 text-th-teal" /> {t.triggerWords}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeVersion.trainedWords.slice(0, 10).map((w) => (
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

            {/* Download Action Footer */}
            {(() => {
              const dlTask = getVersionTask(activeVersion.id);
              return (
                <div className="mt-5 space-y-2 border-t border-white/10 pt-4">
                  {dlTask?.status === 'downloading' && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-th-teal tabular-nums">
                        <span>{t.downloading}</span>
                        <span>{Math.round(dlTask.progress * 100)}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-th-gradient transition-all"
                          style={{ width: `${Math.max(4, Math.round(dlTask.progress * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={`https://civitai.com/models/${activeModel.id}?modelVersionId=${activeVersion.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3.5 py-2 text-xs text-gray-300 hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Civitai
                    </a>

                    {dlTask?.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" /> {t.downloaded}
                      </span>
                    ) : (
                      <button
                        onClick={() => void handleDownload(activeModel, activeVersion)}
                        disabled={startingDownload || dlTask?.status === 'downloading'}
                        className="flex items-center gap-1.5 rounded-full bg-th-gradient px-5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover disabled:opacity-50"
                      >
                        {dlTask?.status === 'downloading' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {dlTask?.status === 'downloading' ? t.downloading : t.downloadToSm}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

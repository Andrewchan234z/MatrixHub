import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type { OpenModelDbDownloadLink, OpenModelDbItem } from '@matrixhub/shared';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

const SCALE_OPTIONS = ['all', '4', '2', '1', '8'];

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export const OpenModelDbBrowser: React.FC = () => {
  const { lang, downloads, showToast } = useAppStore();
  const t = getT(lang);

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [scale, setScale] = useState('all');
  const [arch, setArch] = useState('all');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<OpenModelDbItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [architectures, setArchitectures] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [pickerItem, setPickerItem] = useState<OpenModelDbItem | null>(null);
  const [startingUrl, setStartingUrl] = useState<string | null>(null);

  const fetchUpscalers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.searchOpenModelDb({
        q: query || undefined,
        scale,
        arch,
        page,
        limit: 24,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      if (res.architectures.length > 0) setArchitectures(res.architectures);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load OpenModelDB');
    } finally {
      setLoading(false);
    }
  }, [query, scale, arch, page]);

  useEffect(() => {
    void fetchUpscalers();
  }, [fetchUpscalers]);

  const startDownload = async (item: OpenModelDbItem, link: OpenModelDbDownloadLink) => {
    setStartingUrl(link.url);
    try {
      const res = await api.startGenericDownload({
        source: 'openmodeldb',
        modelName: item.name,
        versionName: `${item.scale || '?'}x ${item.architecture}`,
        fileName: link.fileName,
        downloadUrl: link.url,
        targetFolder: 'ESRGAN',
        baseModel: item.architecture,
        modelType: 'Upscaler',
        tags: item.tags,
        description: item.description,
        creator: item.author,
        sha256: link.sha256,
        previewUrl: item.thumbnailUrl,
        sourceUrl: `https://openmodeldb.info/models/${item.id}`,
        sizeBytes: link.sizeBytes || undefined,
      });
      useAppStore.setState((s) => ({
        downloads: [res.download, ...s.downloads.filter((d) => d.id !== res.download.id)],
      }));
      showToast(
        lang === 'zh-TW'
          ? `開始下載放大模型：${link.fileName}`
          : `Downloading upscaler: ${link.fileName}`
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(queryInput.trim());
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={t.openModelDbPlaceholder}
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {SCALE_OPTIONS.map((sc) => (
            <button
              key={sc}
              onClick={() => {
                setScale(sc);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                scale === sc
                  ? 'bg-white text-[#111214]'
                  : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E]'
              }`}
            >
              {sc === 'all' ? `${t.scaleLabel}: All` : `${sc}x`}
            </button>
          ))}
        </div>

        <select
          value={arch}
          onChange={(e) => {
            setArch(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
        >
          <option value="all">{t.archLabel}: All</option>
          {architectures.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      {total > 0 && (
        <div className="text-[11px] text-gray-400 tabular-nums">
          Page {page} / {totalPages} · {total} upscalers
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-xs text-gray-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-th-teal" />
          Loading OpenModelDB catalog...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center text-xs text-gray-400">
          {t.noModelsFound}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => {
            const primaryLink = item.downloads[0];
            const task = primaryLink ? getUrlTask(primaryLink.url) : undefined;
            return (
              <div
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#1B1C20]"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#141518]">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-mono text-xs text-white/30">
                      {item.scale}x {item.architecture}
                    </div>
                  )}
                  <div className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                    <span className="text-th-teal">{item.scale || '?'}x</span>
                    <span className="mx-1 text-white/30">|</span>
                    <span>{item.architecture}</span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">{item.name}</div>
                    <div className="truncate text-[10px] text-gray-400">{item.author}</div>
                  </div>

                  {task?.status === 'completed' ? (
                    <span className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-500/20 py-1.5 text-[11px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {t.downloaded}
                    </span>
                  ) : (
                    <button
                      onClick={() => {
                        if (item.downloads.length > 1) {
                          setPickerItem(item);
                        } else if (primaryLink) {
                          void startDownload(item, primaryLink);
                        }
                      }}
                      disabled={startingUrl === primaryLink?.url || task?.status === 'downloading'}
                      className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-th-gradient py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      {task?.status === 'downloading' ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      <span>
                        {task?.status === 'downloading'
                          ? `${Math.round(task.progress * 100)}%`
                          : item.downloads.length > 1
                            ? `Download (${item.downloads.length})`
                            : 'ESRGAN'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="flex items-center gap-1 rounded-full border border-white/10 bg-[#1B1C20] px-4 py-1.5 text-xs text-gray-200 hover:bg-[#25272E] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> {t.prevPage}
          </button>
          <span className="text-xs text-gray-400 tabular-nums">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages || loading}
            className="flex items-center gap-1 rounded-full border border-white/10 bg-[#1B1C20] px-4 py-1.5 text-xs text-gray-200 hover:bg-[#25272E] disabled:opacity-40"
          >
            {t.nextPage} <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Multiple Resource Picker Modal */}
      {pickerItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setPickerItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="truncate text-sm font-bold text-white">{pickerItem.name}</h3>
              <button
                onClick={() => setPickerItem(null)}
                className="rounded-lg p-1 text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {pickerItem.downloads.map((dl, idx) => (
                <div
                  key={`${dl.url}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111214] p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs text-white">{dl.fileName}</div>
                    <div className="text-[10px] text-gray-400">
                      {dl.type || 'model'} · {formatBytes(dl.sizeBytes)}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      void startDownload(pickerItem, dl);
                      setPickerItem(null);
                    }}
                    className="shrink-0 rounded-full bg-th-gradient px-3.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

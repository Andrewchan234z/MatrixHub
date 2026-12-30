import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Heart,
  Loader2,
  Lock,
  Search,
  X,
} from 'lucide-react';
import type {
  DownloadTargetFolder,
  HuggingFaceRepoFile,
  HuggingFaceRepoItem,
} from '@matrixhub/shared';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

const QUICK_CHIPS = ['Anima', 'Flux', 'Illustrious', 'Qwen', 'LoRA', 'VAE'];
const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'safetensors', label: 'Safetensors' },
  { value: 'lora', label: 'LoRA' },
  { value: 'diffusers', label: 'Diffusers' },
  { value: 'gguf', label: 'GGUF' },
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

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const HuggingFaceBrowser: React.FC = () => {
  const { lang, downloads, showToast } = useAppStore();
  const t = getT(lang);

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState<'downloads' | 'likes' | 'lastModified'>('downloads');

  const [items, setItems] = useState<HuggingFaceRepoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [activeRepo, setActiveRepo] = useState<HuggingFaceRepoItem | null>(null);
  const [files, setFiles] = useState<HuggingFaceRepoFile[]>([]);
  const [fileFolders, setFileFolders] = useState<Record<string, DownloadTargetFolder>>({});
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState('');
  const [startingUrl, setStartingUrl] = useState<string | null>(null);

  const fetchRepos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.searchHuggingFace({
        q: query || undefined,
        filter,
        sort,
        limit: 24,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search Hugging Face');
    } finally {
      setLoading(false);
    }
  }, [query, filter, sort]);

  useEffect(() => {
    void fetchRepos();
  }, [fetchRepos]);

  const openRepo = async (repo: HuggingFaceRepoItem) => {
    setActiveRepo(repo);
    setFiles([]);
    setFilesLoading(true);
    setFilesError('');
    try {
      const res = await api.getHuggingFaceFiles(repo.id);
      setFiles(res.files);
      const map: Record<string, DownloadTargetFolder> = {};
      for (const f of res.files) {
        map[f.downloadUrl] = f.suggestedFolder;
      }
      setFileFolders(map);
    } catch (err) {
      setFilesError(err instanceof Error ? err.message : 'Failed to list repository files');
    } finally {
      setFilesLoading(false);
    }
  };

  const handleDownloadFile = async (repo: HuggingFaceRepoItem, file: HuggingFaceRepoFile) => {
    const folder = fileFolders[file.downloadUrl] || file.suggestedFolder;
    setStartingUrl(file.downloadUrl);
    try {
      const res = await api.startGenericDownload({
        source: 'huggingface',
        modelName: repo.name,
        versionName: repo.author,
        fileName: file.fileName,
        downloadUrl: file.downloadUrl,
        targetFolder: folder,
        baseModel: repo.tags.find((tg) => /flux|sdxl|anima|illustrious|pony/i.test(tg)) || 'Unknown',
        modelType: folder,
        tags: repo.tags,
        creator: repo.author,
        sourceUrl: `https://huggingface.co/${repo.id}`,
        sizeBytes: file.sizeBytes || undefined,
      });
      useAppStore.setState((s) => ({
        downloads: [res.download, ...s.downloads.filter((d) => d.id !== res.download.id)],
      }));
      showToast(
        lang === 'zh-TW'
          ? `開始下載至 ${folder}：${file.fileName}`
          : `Downloading to ${folder}: ${file.fileName}`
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
            placeholder={t.hfSearchPlaceholder}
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              onClick={() => {
                setQueryInput(chip);
                setQuery(chip);
              }}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                query.toLowerCase() === chip.toLowerCase()
                  ? 'bg-th-teal/20 text-th-teal ring-1 ring-th-teal/40'
                  : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E]'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
          >
            {FILTER_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none"
          >
            <option value="downloads">Most Downloaded</option>
            <option value="likes">Most Liked</option>
            <option value="lastModified">Recently Updated</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-xs text-gray-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-th-teal" />
          Loading Hugging Face repositories...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center text-xs text-gray-400">
          {t.noModelsFound}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((repo) => (
            <div
              key={repo.id}
              onClick={() => void openRepo(repo)}
              className="flex cursor-pointer flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#1B1C20] p-4 transition hover:-translate-y-0.5 hover:border-white/25"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[10px] text-gray-400">
                      {repo.author}
                    </div>
                    <div className="truncate text-sm font-semibold text-white">{repo.name}</div>
                  </div>
                  {repo.gated && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                      <Lock className="h-2.5 w-2.5" /> {t.gatedBadge}
                    </span>
                  )}
                </div>

                {repo.tags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {repo.tags.slice(0, 5).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-[#111214] px-2 py-0.5 font-mono text-[10px] text-gray-400"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px] text-gray-400 tabular-nums">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <Download className="h-3 w-3 text-th-teal" />
                    {formatCompact(repo.downloads)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="h-3 w-3 text-th-orange" />
                    {formatCompact(repo.likes)}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-medium text-gray-200">
                  <FolderOpen className="h-3 w-3" /> {t.openFiles}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Repository Files Drawer */}
      {activeRepo && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setActiveRepo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-[11px] text-th-teal">{activeRepo.id}</div>
                <h2 className="mt-1 truncate text-lg font-bold text-white">{activeRepo.name}</h2>
              </div>
              <button
                onClick={() => setActiveRepo(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {filesLoading && (
              <div className="flex items-center justify-center py-12 text-xs text-gray-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-th-teal" />
                Scanning repository weights...
              </div>
            )}

            {filesError && (
              <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {filesError}
              </div>
            )}

            {!filesLoading && !filesError && files.length === 0 && (
              <div className="mt-4 rounded-xl border border-white/10 bg-[#111214] p-6 text-center text-xs text-gray-400">
                No `.safetensors` / `.ckpt` / `.pth` / `.gguf` weight files found in `main` branch.
              </div>
            )}

            {!filesLoading && files.length > 0 && (
              <div className="mt-4 space-y-2">
                {files.map((file) => {
                  const task = getUrlTask(file.downloadUrl);
                  return (
                    <div
                      key={file.path}
                      className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#111214] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs text-white">{file.fileName}</div>
                        <div className="truncate font-mono text-[10px] text-gray-500">
                          {file.path} · {formatBytes(file.sizeBytes)}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <select
                          value={fileFolders[file.downloadUrl] || file.suggestedFolder}
                          onChange={(e) =>
                            setFileFolders((prev) => ({
                              ...prev,
                              [file.downloadUrl]: e.target.value as DownloadTargetFolder,
                            }))
                          }
                          className="h-8 rounded-lg border border-white/10 bg-[#18191D] px-2 text-[11px] text-gray-200 outline-none"
                        >
                          {FOLDER_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>

                        {task?.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1.5 text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" /> {t.downloaded}
                          </span>
                        ) : (
                          <button
                            disabled={
                              startingUrl === file.downloadUrl || task?.status === 'downloading'
                            }
                            onClick={() => void handleDownloadFile(activeRepo, file)}
                            className="inline-flex items-center gap-1 rounded-full bg-th-gradient px-3.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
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
            )}

            <div className="mt-4 flex justify-start border-t border-white/10 pt-3">
              <a
                href={`https://huggingface.co/${activeRepo.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs text-gray-300 hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open on Hugging Face
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

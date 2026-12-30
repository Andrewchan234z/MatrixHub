import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';
import { CivitaiBrowser } from './CivitaiBrowser';
import { CivArchiveBrowser } from './CivArchiveBrowser';
import { HuggingFaceBrowser } from './HuggingFaceBrowser';
import { OpenModelDbBrowser } from './OpenModelDbBrowser';
import { DirectUrlImporter } from './DirectUrlImporter';

type BrowserSource = 'civitai' | 'civarchive' | 'huggingface' | 'openmodeldb' | 'direct';

const SOURCES: Array<{ id: BrowserSource; label: string }> = [
  { id: 'civitai', label: 'CivitAI' },
  { id: 'civarchive', label: 'CivArchive' },
  { id: 'huggingface', label: 'Hugging Face' },
  { id: 'openmodeldb', label: 'OpenModelDB' },
  { id: 'direct', label: 'Direct URL' },
];

export const OnlineModelBrowser: React.FC = () => {
  const { lang, downloads } = useAppStore();
  const t = getT(lang);
  const [source, setSource] = useState<BrowserSource>('civitai');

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

  const activeDownloads = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'failed'
  );

  return (
    <div className="space-y-4">
      {/* Shared Live Download Queue Strip */}
      {activeDownloads.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-th-teal/30 bg-[#161E22] p-3">
          <div className="text-xs font-semibold text-th-teal">{t.activeDownloads}</div>
          {activeDownloads.map((dl) => (
            <div key={dl.id} className="space-y-1.5 rounded-xl bg-[#111214]/90 p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-medium text-white">
                    {dl.source && (
                      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-th-orange">
                        {dl.source}
                      </span>
                    )}
                    <span className="truncate">
                      {dl.modelName} · {dl.versionName}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-gray-400">
                    {dl.targetFolder ? `${dl.targetFolder}/` : ''}
                    {dl.fileName}
                    {dl.status === 'downloading' && dl.downloadedBytes > 0
                      ? ` · ${(dl.downloadedBytes / (1024 * 1024)).toFixed(1)}${
                          dl.totalBytes > 0
                            ? ` / ${(dl.totalBytes / (1024 * 1024)).toFixed(1)}`
                            : ''
                        } MB`
                      : ''}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {dl.status === 'downloading' ? (
                    <>
                      <span className="font-mono text-[11px] font-semibold text-th-teal tabular-nums">
                        {dl.totalBytes > 0 ? `${Math.round(dl.progress * 100)}%` : '...'}
                      </span>
                      <button
                        onClick={() => void api.cancelDownload(dl.id)}
                        className="rounded-lg bg-red-500/20 px-2 py-1 text-[10px] text-red-300"
                      >
                        {t.cancel}
                      </button>
                    </>
                  ) : (
                    <span className="max-w-[220px] truncate text-[10px] text-red-300">
                      {dl.error || 'Failed'}
                    </span>
                  )}
                </div>
              </div>
              {dl.status === 'downloading' && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-th-gradient transition-all duration-200"
                    style={{
                      width: `${
                        dl.totalBytes > 0 ? Math.max(4, Math.round(dl.progress * 100)) : 35
                      }%`,
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Platform Switcher Pills */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] pb-2.5">
        {SOURCES.map((tab) => {
          const active = source === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSource(tab.id)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-white text-[#111214] shadow-sm'
                  : 'border border-white/10 bg-[#1B1C20] text-gray-300 hover:bg-[#25272E] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Source View */}
      {source === 'civitai' && <CivitaiBrowser hideDownloadQueue />}
      {source === 'civarchive' && <CivArchiveBrowser />}
      {source === 'huggingface' && <HuggingFaceBrowser />}
      {source === 'openmodeldb' && <OpenModelDbBrowser />}
      {source === 'direct' && <DirectUrlImporter />}
    </div>
  );
};

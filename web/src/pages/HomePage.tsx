import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Cpu,
  QrCode,
  Sliders,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { GalleryItem } from '@matrixhub/shared';
import { api, withMediaToken } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { getT } from '../i18n/translations';
import { ModelCard } from '../components/models/ModelCard';
import { ImageLightbox } from '../components/gallery/ImageLightbox';

export const HomePage: React.FC = () => {
  const {
    lang,
    privacyBlur,
    systemStatus,
    models,
    gallery,
    presets,
    workflows,
    setPage,
    setPairModalOpen,
    selectCheckpoint,
    addLora,
    updateStudio,
    applyMetadataToStudio,
    refreshModels,
    refreshGallery,
    showToast,
  } = useAppStore();

  const t = getT(lang);
  const [modelTab, setModelTab] = useState<string>('all');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const featuredModels = useMemo(() => {
    let list = models.filter(
      (m) => m.category === 'checkpoint' || m.category === 'diffusion_model' || m.category === 'lora'
    );
    if (modelTab === 'lora') {
      list = list.filter((m) => m.category === 'lora');
    } else if (modelTab !== 'all') {
      list = list.filter((m) => m.baseModel.toLowerCase() === modelTab.toLowerCase());
    }
    return list.slice(0, 10);
  }, [models, modelTab]);

  const recentItems = useMemo(() => gallery.slice(0, 15), [gallery]);
  const activeLightboxItem: GalleryItem | null =
    lightboxIdx !== null ? recentItems[lightboxIdx] || null : null;

  const gpu = systemStatus?.gpu;
  const vramPct =
    gpu && gpu.vramTotalMb > 0 ? Math.min(100, Math.round((gpu.vramUsedMb / gpu.vramTotalMb) * 100)) : 0;
  const activeBackend = systemStatus?.activeBackend || 'mock';

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 px-3 py-3 sm:px-5 sm:py-4">
      {/* Compact Single-Strip Live Status & Telemetry Bar (keeps images above the fold!) */}
      <section className="flex flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-[#18191D] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <span
              className={`h-2 w-2 rounded-full ${
                activeBackend === 'mock'
                  ? 'bg-th-gold'
                  : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
              }`}
            />
            <span>
              {activeBackend === 'comfyui'
                ? t.connectedComfy
                : activeBackend === 'forge'
                  ? t.connectedForge
                  : t.demoSandboxBanner}
            </span>
          </span>

          <div className="flex items-center gap-2 text-[11px] text-gray-400">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-th-teal" />
            <span className="max-w-[160px] truncate sm:max-w-[220px]">
              {gpu?.name || t.localGpuTelemetry}
            </span>
            {gpu && gpu.vramTotalMb > 0 ? (
              <div className="flex items-center gap-1.5 tabular-nums">
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-th-teal to-th-orange transition-all"
                    style={{ width: `${Math.max(6, vramPct)}%` }}
                  />
                </div>
                <span className="font-mono text-[10px] text-gray-300">
                  {(gpu.vramUsedMb / 1024).toFixed(1)}/{(gpu.vramTotalMb / 1024).toFixed(0)}G
                </span>
              </div>
            ) : (
              <span className="text-[10px] text-gray-500">{t.standby}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={() => setPage('studio')}
            className="flex items-center gap-1.5 rounded-full bg-th-gradient px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-md transition hover:bg-th-gradient-hover active:scale-95"
          >
            <Sparkles className="h-3 w-3" />
            <span>{t.openStudio}</span>
          </button>
          <button
            onClick={() => setPairModalOpen(true)}
            className="flex items-center gap-1 rounded-full border border-white/10 bg-[#22242A] px-3 py-1.5 text-[11px] font-medium text-gray-200 hover:bg-[#2B2E36]"
          >
            <QrCode className="h-3.5 w-3.5 text-th-teal" />
            <span className="hidden sm:inline">{t.pairPhone}</span>
          </button>
          <button
            onClick={() => setPage('settings')}
            className="text-[11px] text-gray-400 hover:text-white"
          >
            {t.configure}
          </button>
        </div>
      </section>

      {/* Recent Creations Masonry Feed (Front & Center for Easy Watch Mode!) */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">{t.recentCreations}</h2>
          <button
            onClick={() => setPage('gallery')}
            className="flex items-center gap-0.5 text-xs text-gray-400 hover:text-white"
          >
            <span>{t.viewMore}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {recentItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-12 text-center">
            <Sparkles className="h-7 w-7 text-th-orange/80" />
            <p className="mt-2 text-sm font-medium text-gray-200">{t.noCreationsYet}</p>
            <p className="mt-1 text-xs text-gray-500">{t.noCreationsHint}</p>
            <button
              onClick={() => setPage('studio')}
              className="mt-4 rounded-full bg-th-gradient px-4 py-2 text-xs font-semibold text-white"
            >
              {t.openStudio}
            </button>
          </div>
        ) : (
          <div className="columns-2 gap-3 space-y-3 sm:columns-3 lg:columns-4 xl:columns-5">
            {recentItems.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => setLightboxIdx(idx)}
                className="group relative break-inside-avoid cursor-pointer overflow-hidden rounded-xl border border-white/[0.08] bg-[#1B1C20]"
              >
                <img
                  src={withMediaToken(item.thumbnailUrl || item.url) || item.url}
                  alt={item.fileName}
                  loading="lazy"
                  decoding="async"
                  className={`block h-auto w-full object-cover transition duration-300 group-hover:scale-[1.03] ${
                    privacyBlur ? 'scale-110 blur-xl' : ''
                  }`}
                />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/80 via-black/30 to-transparent p-2">
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-[10px] font-medium text-white/90">
                      {item.metadata?.checkpoint || item.fileName}
                    </p>
                  </div>
                  {item.metadata && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        applyMetadataToStudio(item.metadata!);
                      }}
                      className="shrink-0 rounded-full bg-th-gradient px-2 py-0.5 text-[10px] font-semibold text-white shadow"
                    >
                      {t.remix}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Local Models & LoRAs Showcase */}
      <section>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-white">{t.localModelsTitle}</h2>
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {['all', 'Illustrious', 'SDXL', 'Pony', 'Anima', 'lora'].map((tab) => {
                const active = modelTab === tab;
                return (
                  <button
                    key={tab}
                    onClick={() => setModelTab(tab)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'bg-white text-[#111214]'
                        : 'bg-[#1B1C20] text-gray-400 hover:bg-[#25272E] hover:text-white'
                    }`}
                  >
                    {tab === 'all' ? t.all : tab === 'lora' ? t.loras : tab}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            onClick={() => setPage('models')}
            className="flex items-center gap-0.5 text-xs text-gray-400 hover:text-white"
          >
            <span>{t.viewMore}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {featuredModels.map((m) => (
            <ModelCard
              key={m.id}
              model={m}
              onSelect={() => setPage('models')}
              onQuickUse={(model) =>
                model.category === 'lora' ? addLora(model, true) : selectCheckpoint(model, true)
              }
              onToggleFavorite={async (model) => {
                await api.toggleModelFavorite(model.id);
                await refreshModels();
              }}
            />
          ))}
        </div>
      </section>

      {/* Quick Workflows & Presets Carousel */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">{t.quickWorkflows}</h2>
          <button
            onClick={() => setPage('workflows')}
            className="flex items-center gap-0.5 text-xs text-gray-400 hover:text-white"
          >
            <span>{t.viewMore}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                updateStudio({ ...p.params, mode: 'txt2img' });
                setPage('studio');
                showToast(`${t.presets}: ${p.name}`);
              }}
              className="group flex w-56 shrink-0 flex-col justify-between rounded-xl border border-white/[0.08] bg-[#1B1C20] p-3 text-left transition hover:border-th-accent/50 hover:bg-[#22242A]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-th-accent/15 px-2 py-0.5 text-[10px] font-semibold text-th-orange">
                  <Sliders className="h-3 w-3" /> {t.presets}
                </span>
                <Sparkles className="h-3.5 w-3.5 text-gray-500 group-hover:text-th-accent" />
              </div>
              <div className="mt-2.5">
                <div className="truncate text-xs font-semibold text-white">{p.name}</div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-gray-400">{p.description}</div>
              </div>
            </button>
          ))}

          {workflows.map((wf) => (
            <button
              key={wf.id}
              onClick={() => {
                updateStudio({
                  mode: 'workflow',
                  workflowId: wf.id,
                  workflowInputs: Object.fromEntries(wf.fields.map((f) => [f.id, f.defaultValue])),
                });
                setPage('studio');
                showToast(`${t.workflowMode}: ${wf.name}`);
              }}
              className="group flex w-60 shrink-0 flex-col justify-between rounded-xl border border-white/[0.08] bg-[#1B1C20] p-3 text-left transition hover:border-th-teal/50 hover:bg-[#22242A]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-th-teal/15 px-2 py-0.5 text-[10px] font-semibold text-th-teal">
                  <Workflow className="h-3 w-3" /> COMFYFLOW
                </span>
                <span className="text-[10px] text-gray-500">{wf.fields.length}</span>
              </div>
              <div className="mt-2.5">
                <div className="truncate text-xs font-semibold text-white">{wf.name}</div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-gray-400">{wf.description}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      <ImageLightbox
        item={activeLightboxItem}
        positionLabel={lightboxIdx !== null ? `${lightboxIdx + 1} / ${recentItems.length}` : undefined}
        hasPrev={lightboxIdx !== null && lightboxIdx > 0}
        hasNext={lightboxIdx !== null && lightboxIdx < recentItems.length - 1}
        onPrev={() => setLightboxIdx((i) => (i !== null && i > 0 ? i - 1 : i))}
        onNext={() => setLightboxIdx((i) => (i !== null && i < recentItems.length - 1 ? i + 1 : i))}
        onClose={() => setLightboxIdx(null)}
        onToggleFavorite={async (id) => {
          await api.toggleGalleryFavorite(id);
          await refreshGallery();
        }}
        onDelete={async (id) => {
          await api.deleteGalleryItem(id);
          await refreshGallery();
          setLightboxIdx(null);
          showToast(lang === 'zh-TW' ? '圖片已刪除' : 'Image deleted');
        }}
      />
    </div>
  );
};

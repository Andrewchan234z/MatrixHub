import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Cpu,
  QrCode,
  Sliders,
  Sparkles,
  Workflow,
  Zap,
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
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);

  const featuredModels = useMemo(() => {
    let list = models.filter((m) => m.category === 'checkpoint' || m.category === 'lora');
    if (modelTab === 'lora') {
      list = list.filter((m) => m.category === 'lora');
    } else if (modelTab !== 'all') {
      list = list.filter((m) => m.baseModel.toLowerCase() === modelTab.toLowerCase());
    }
    return list.slice(0, 10);
  }, [models, modelTab]);

  const gpu = systemStatus?.gpu;
  const vramPct =
    gpu && gpu.vramTotalMb > 0 ? Math.min(100, Math.round((gpu.vramUsedMb / gpu.vramTotalMb) * 100)) : 0;

  return (
    <div className="mx-auto max-w-[1600px] space-y-7 px-3 py-4 sm:px-5">
      {/* Hero Banner Strip for Local PC + Stability Matrix Status */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Primary Hero Launch Card */}
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#2B1622] via-[#1B1722] to-[#16171C] p-5 lg:col-span-2">
          <div
            className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full opacity-35 blur-3xl"
            style={{ background: 'linear-gradient(135deg, #F04E6E, #F58529)' }}
          />
          <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-gray-200">
                <Zap className="h-3 w-3 text-th-orange" />
                <span>
                  {systemStatus?.activeBackend === 'comfyui'
                    ? 'Connected to ComfyUI (:8188)'
                    : systemStatus?.activeBackend === 'forge'
                      ? 'Connected to WebUI Forge / A1111 (:7860)'
                      : 'Demo Sandbox Active · Start ComfyUI or Forge to use local GPU'}
                </span>
              </div>
              <h1 className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
                Local Stability Matrix Studio
              </h1>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-gray-300">
                Control ComfyUI &amp; WebUI Forge from your Android phone or desktop with your shared
                local checkpoints, LoRAs, ComfyUI workflows, and live step previews.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                onClick={() => setPage('studio')}
                className="flex items-center gap-1.5 rounded-full bg-th-gradient px-4 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-th-gradient-hover"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t.openStudio}</span>
              </button>
              <button
                onClick={() => setPairModalOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-3.5 py-2 text-xs font-medium text-gray-100 hover:bg-black/60"
              >
                <QrCode className="h-3.5 w-3.5 text-th-teal" />
                <span>{t.pairPhone}</span>
              </button>
            </div>
          </div>
        </div>

        {/* GPU & Package Telemetry Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#18191D] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Cpu className="h-4 w-4 text-th-teal" />
              <span className="truncate">{gpu?.name || 'Local GPU Telemetry'}</span>
            </div>
            <button
              onClick={() => setPage('settings')}
              className="text-[11px] text-gray-400 hover:text-white"
            >
              Configure →
            </button>
          </div>

          <div className="my-3">
            <div className="flex justify-between text-[11px] text-gray-400 tabular-nums">
              <span>{t.vram}</span>
              <span>
                {gpu && gpu.vramTotalMb > 0
                  ? `${(gpu.vramUsedMb / 1024).toFixed(1)} / ${(gpu.vramTotalMb / 1024).toFixed(1)} GB (${vramPct}%)`
                  : 'Standby'}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-th-teal to-th-orange transition-all"
                style={{ width: `${gpu && gpu.vramTotalMb > 0 ? Math.max(6, vramPct) : 12}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {systemStatus?.backends.map((b) => (
              <span
                key={b.type}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                  b.online
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-white/5 text-gray-500'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    b.online ? 'bg-emerald-400' : 'bg-gray-600'
                  }`}
                />
                {b.name}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Section 1: Quick Workflows & Presets Carousel */}
      <section>
        <div className="mb-3 flex items-center justify-between">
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
                showToast(`Applied preset: ${p.name}`);
              }}
              className="group flex w-60 shrink-0 flex-col justify-between rounded-xl border border-white/[0.08] bg-[#1B1C20] p-3.5 text-left transition hover:border-th-accent/50 hover:bg-[#22242A]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-th-accent/15 px-2 py-0.5 text-[10px] font-semibold text-th-orange">
                  <Sliders className="h-3 w-3" /> PRESET
                </span>
                <Sparkles className="h-3.5 w-3.5 text-gray-500 group-hover:text-th-accent" />
              </div>
              <div className="mt-3">
                <div className="truncate text-xs font-semibold text-white">{p.name}</div>
                <div className="mt-1 line-clamp-2 text-[11px] text-gray-400">{p.description}</div>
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
                  workflowInputs: Object.fromEntries(
                    wf.fields.map((f) => [f.id, f.defaultValue])
                  ),
                });
                setPage('studio');
                showToast(`Loaded workflow: ${wf.name}`);
              }}
              className="group flex w-64 shrink-0 flex-col justify-between rounded-xl border border-white/[0.08] bg-[#1B1C20] p-3.5 text-left transition hover:border-th-teal/50 hover:bg-[#22242A]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-th-teal/15 px-2 py-0.5 text-[10px] font-semibold text-th-teal">
                  <Workflow className="h-3 w-3" /> COMFYFLOW
                </span>
                <span className="text-[10px] text-gray-500">{wf.fields.length} inputs</span>
              </div>
              <div className="mt-3">
                <div className="truncate text-xs font-semibold text-white">{wf.name}</div>
                <div className="mt-1 line-clamp-2 text-[11px] text-gray-400">{wf.description}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Section 2: Local Models & LoRAs Showcase */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-white">{t.localModelsTitle}</h2>
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {['all', 'Illustrious', 'SDXL', 'Flux.1', 'lora'].map((tab) => {
                const active = modelTab === tab;
                return (
                  <button
                    key={tab}
                    onClick={() => setModelTab(tab)}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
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

      {/* Section 3: Recent Creations Masonry Feed */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">{t.recentCreations}</h2>
          <button
            onClick={() => setPage('gallery')}
            className="flex items-center gap-0.5 text-xs text-gray-400 hover:text-white"
          >
            <span>{t.viewMore}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {gallery.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-12 text-center">
            <Sparkles className="h-7 w-7 text-th-orange/80" />
            <p className="mt-2 text-sm font-medium text-gray-200">No local creations yet</p>
            <p className="mt-1 text-xs text-gray-500">
              Generate your first image in Studio — outputs appear here with full Remix metadata.
            </p>
            <button
              onClick={() => setPage('studio')}
              className="mt-4 rounded-full bg-th-gradient px-4 py-2 text-xs font-semibold text-white"
            >
              {t.openStudio}
            </button>
          </div>
        ) : (
          <div className="columns-2 gap-3 space-y-3 sm:columns-3 lg:columns-4 xl:columns-5">
            {gallery.slice(0, 15).map((item) => (
              <div
                key={item.id}
                onClick={() => setLightboxItem(item)}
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
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2.5 opacity-0 transition group-hover:opacity-100">
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-[11px] font-medium text-white">
                      {item.metadata?.prompt || item.fileName}
                    </p>
                    <p className="truncate text-[10px] text-gray-300">
                      {item.metadata?.checkpoint || item.sourceFolder}
                    </p>
                  </div>
                  {item.metadata && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        applyMetadataToStudio(item.metadata!);
                      }}
                      className="shrink-0 rounded-full bg-th-gradient px-2.5 py-1 text-[10px] font-semibold text-white"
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

      <ImageLightbox
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
        onToggleFavorite={async (id) => {
          await api.toggleGalleryFavorite(id);
          await refreshGallery();
          setLightboxItem((cur) => (cur ? { ...cur, favorite: !cur.favorite } : null));
        }}
        onDelete={async (id) => {
          await api.deleteGalleryItem(id);
          await refreshGallery();
          showToast('Image deleted');
        }}
      />
    </div>
  );
};

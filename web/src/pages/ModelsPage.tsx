import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FolderSync,
  Plus,
  Search,
  Sparkles,
  Star,
  Tag,
  X,
} from 'lucide-react';
import type { LocalModel, ModelCategory } from '@matrixhub/shared';
import { api, withMediaToken } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { getT } from '../i18n/translations';
import { ModelCard, formatBytes } from '../components/models/ModelCard';
import { OnlineModelBrowser } from '../components/models/OnlineModelBrowser';

export const ModelsPage: React.FC = () => {
  const {
    models,
    isDemoCatalog,
    globalSearch,
    setGlobalSearch,
    lang,
    selectCheckpoint,
    addLora,
    injectTriggerWord,
    refreshModels,
    refreshSystem,
    showToast,
  } = useAppStore();

  const t = getT(lang);
  const [pageTab, setPageTab] = useState<'local' | 'browser'>('local');
  const [category, setCategory] = useState<'all' | ModelCategory>('all');
  const [baseFilter, setBaseFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'size' | 'favorites'>('recent');
  const [selectedModel, setSelectedModel] = useState<LocalModel | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [copiedTrigger, setCopiedTrigger] = useState<string | null>(null);

  const baseModels = useMemo(() => {
    const set = new Set<string>();
    for (const m of models) set.add(m.baseModel);
    return Array.from(set).sort();
  }, [models]);

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    let list = models.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (baseFilter !== 'all' && m.baseModel !== baseFilter) return false;
      if (q) {
        const hit =
          m.displayName.toLowerCase().includes(q) ||
          m.fileName.toLowerCase().includes(q) ||
          m.baseModel.toLowerCase().includes(q) ||
          m.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          m.triggerWords.some((w) => w.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });

    list = [...list];
    if (sortBy === 'name') {
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
    } else if (sortBy === 'size') {
      list.sort((a, b) => b.sizeBytes - a.sizeBytes);
    } else if (sortBy === 'favorites') {
      list.sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));
    } else {
      list.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    }
    return list;
  }, [models, category, baseFilter, globalSearch, sortBy]);

  const handleQuickUse = (model: LocalModel) => {
    if (model.category === 'checkpoint' || model.category === 'diffusion_model') {
      selectCheckpoint(model, true);
    } else if (model.category === 'lora') {
      addLora(model, true);
    }
  };

  const handleFavorite = async (model: LocalModel) => {
    await api.toggleModelFavorite(model.id);
    await refreshModels();
    if (selectedModel?.id === model.id) {
      setSelectedModel((prev) => (prev ? { ...prev, favorite: !prev.favorite } : null));
    }
  };

  const handleRescan = async () => {
    setRescanning(true);
    try {
      await api.rescan();
      await Promise.all([refreshModels(), refreshSystem()]);
      showToast('Rescanned Stability Matrix Models folder');
    } finally {
      setRescanning(false);
    }
  };

  const categoryTabs: Array<{ id: 'all' | ModelCategory; label: string }> = [
    { id: 'all', label: t.all },
    { id: 'checkpoint', label: t.checkpoints },
    { id: 'diffusion_model', label: t.diffusionUnet },
    { id: 'lora', label: t.loras },
    { id: 'vae', label: t.vaes },
    { id: 'controlnet', label: t.controlnets },
    { id: 'embedding', label: t.embeddings },
    { id: 'upscaler', label: t.upscalers },
  ];

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-5">
      {/* Page Header with Local Models | Civitai Browser Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-full border border-white/10 bg-[#1B1C20] p-1">
            <button
              onClick={() => setPageTab('local')}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                pageTab === 'local' ? 'bg-white text-[#111214]' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t.localModelsTab} ({models.length})
            </button>
            <button
              onClick={() => setPageTab('browser')}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                pageTab === 'browser'
                  ? 'bg-th-gradient text-white shadow'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {t.onlineBrowserTab}
            </button>
          </div>
          {pageTab === 'local' && isDemoCatalog && (
            <span className="rounded-full border border-th-gold/40 bg-th-gold/10 px-2.5 py-0.5 text-[11px] font-medium text-th-gold">
              {t.demoCatalogBanner}
            </span>
          )}
        </div>

        {pageTab === 'local' && (
          <button
            onClick={handleRescan}
            disabled={rescanning}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1D1E23] px-3.5 py-1.5 text-xs font-medium text-gray-200 transition hover:border-white/25 hover:bg-[#262830] disabled:opacity-50"
          >
            <FolderSync className={`h-3.5 w-3.5 text-th-teal ${rescanning ? 'animate-spin' : ''}`} />
            <span>{t.rescan}</span>
          </button>
        )}
      </div>

      {pageTab === 'browser' ? (
        <div className="mt-4">
          <OnlineModelBrowser />
        </div>
      ) : (
        <>
          {/* Filter Toolbar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {/* Category Pills (Active = crisp inverted white pill) */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
          {categoryTabs.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCategory(tab.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-white text-[#111214] shadow-sm'
                    : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative md:hidden">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Filter..."
              className="h-8 w-36 rounded-lg border border-white/10 bg-[#1B1C20] pl-8 pr-2 text-xs text-white outline-none"
            />
          </div>

          <select
            value={baseFilter}
            onChange={(e) => setBaseFilter(e.target.value)}
            className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none focus:border-white/25"
          >
            <option value="all">{t.baseAll}</option>
            {baseModels.map((bm) => (
              <option key={bm} value={bm}>
                {bm}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-8 rounded-lg border border-white/10 bg-[#1B1C20] px-2.5 text-xs text-gray-200 outline-none focus:border-white/25"
          >
            <option value="recent">{t.sortRecent}</option>
            <option value="favorites">{t.sortFavorites}</option>
            <option value="name">{t.sortName}</option>
            <option value="size">{t.sortSize}</option>
          </select>
        </div>
      </div>

      {/* Responsive Model Grid (2 cols mobile, 4-5 cols desktop) */}
      {filtered.length === 0 ? (
        <div className="mt-16 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center">
          <p className="text-sm font-medium text-gray-300">{t.noModelsFound}</p>
          <p className="mt-1 text-xs text-gray-500">{t.noModelsHint}</p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((m) => (
            <ModelCard
              key={m.id}
              model={m}
              onSelect={setSelectedModel}
              onQuickUse={handleQuickUse}
              onToggleFavorite={handleFavorite}
            />
          ))}
        </div>
      )}
        </>
      )}

      {/* Model Detail Drawer / Modal */}
      {selectedModel && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setSelectedModel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-th-orange">
                    {selectedModel.category}
                  </span>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-th-teal">
                    {selectedModel.baseModel}
                  </span>
                  <span className="text-[11px] text-gray-400 tabular-nums">
                    {formatBytes(selectedModel.sizeBytes)}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-white">{selectedModel.displayName}</h2>
                <p className="mt-0.5 break-all font-mono text-[11px] text-gray-400">
                  {selectedModel.relativePath}
                </p>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleFavorite(selectedModel)}
                  className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-th-gold"
                >
                  <Star
                    className={`h-4 w-4 ${selectedModel.favorite ? 'fill-th-gold text-th-gold' : ''}`}
                  />
                </button>
                <button
                  onClick={() => setSelectedModel(null)}
                  className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {selectedModel.previewUrl && (
              <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#111214]">
                <img
                  src={withMediaToken(selectedModel.previewUrl) || ''}
                  alt={selectedModel.displayName}
                  className="max-h-64 w-full object-contain"
                />
              </div>
            )}

            {selectedModel.description && (
              <p className="mt-3 text-xs leading-relaxed text-gray-300">
                {selectedModel.description}
              </p>
            )}

            {selectedModel.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedModel.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/10 bg-[#111214] px-2.5 py-0.5 text-[11px] text-gray-300"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            {/* Trigger Words */}
            {selectedModel.triggerWords.length > 0 && (
              <div className="mt-4 rounded-xl border border-white/10 bg-[#111214] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-gray-200">
                  <Tag className="h-3.5 w-3.5 text-th-teal" />
                  <span>{t.triggerWords} (tap to add to prompt)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedModel.triggerWords.map((word) => (
                    <button
                      key={word}
                      onClick={() => {
                        injectTriggerWord(word);
                        navigator.clipboard?.writeText(word).catch(() => {});
                        setCopiedTrigger(word);
                        setTimeout(() => setCopiedTrigger(null), 1500);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#1D1E23] px-2.5 py-1 text-xs text-gray-200 transition hover:border-th-teal/50 hover:text-white"
                    >
                      <span>{word}</span>
                      {copiedTrigger === word ? (
                        <Check className="h-3 w-3 text-th-teal" />
                      ) : (
                        <Copy className="h-3 w-3 text-gray-500" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* CTA Footer */}
            <div className="mt-5 flex items-center justify-end gap-2 border-t border-white/10 pt-4">
              {(selectedModel.category === 'checkpoint' ||
                selectedModel.category === 'diffusion_model') && (
                <button
                  onClick={() => {
                    selectCheckpoint(selectedModel, true);
                    setSelectedModel(null);
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-th-gradient px-5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.useInStudio}</span>
                </button>
              )}
              {selectedModel.category === 'lora' && (
                <button
                  onClick={() => {
                    addLora(selectedModel, true);
                    setSelectedModel(null);
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-th-gradient px-5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.addLora} &amp; Open Studio</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

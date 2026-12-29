import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import type { LocalModel, ModelCategory } from '@matrixhub/shared';
import { withMediaToken } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { formatBytes } from '../models/ModelCard';

interface ModelPickerModalProps {
  open: boolean;
  category: Extract<ModelCategory, 'checkpoint' | 'lora'>;
  models: LocalModel[];
  selectedPaths: string[];
  activeBaseModel?: string;
  onSelect: (model: LocalModel) => void;
  onClose: () => void;
}

function isBaseCompatible(loraBase: string, ckptBase?: string): boolean {
  if (!ckptBase) return false;
  const a = loraBase.toLowerCase();
  const b = ckptBase.toLowerCase();
  if (a === b) return true;
  const sdxlFamily = (x: string) =>
    x.includes('illustrious') || x.includes('sdxl') || x.includes('noobai');
  return sdxlFamily(a) && sdxlFamily(b);
}

export const ModelPickerModal: React.FC<ModelPickerModalProps> = ({
  open,
  category,
  models,
  selectedPaths,
  activeBaseModel,
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [baseFilter, setBaseFilter] = useState('all');
  const privacyBlur = useAppStore((s) => s.privacyBlur);

  const categoryModels = useMemo(
    () =>
      models.filter((m) =>
        category === 'checkpoint'
          ? m.category === 'checkpoint' || m.category === 'diffusion_model'
          : m.category === category
      ),
    [models, category]
  );

  const baseModels = useMemo(() => {
    const s = new Set<string>();
    for (const m of categoryModels) s.add(m.baseModel);
    return Array.from(s).sort();
  }, [categoryModels]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = categoryModels.filter((m) => {
      if (baseFilter !== 'all' && m.baseModel !== baseFilter) return false;
      if (q) {
        return (
          m.displayName.toLowerCase().includes(q) ||
          m.fileName.toLowerCase().includes(q) ||
          m.baseModel.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q)) ||
          m.triggerWords.some((w) => w.toLowerCase().includes(q))
        );
      }
      return true;
    });
    if (category === 'lora' && activeBaseModel) {
      return [...list].sort(
        (a, b) =>
          Number(isBaseCompatible(b.baseModel, activeBaseModel)) -
          Number(isBaseCompatible(a.baseModel, activeBaseModel))
      );
    }
    return list;
  }, [categoryModels, baseFilter, search, category, activeBaseModel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-[#18191D] shadow-2xl sm:rounded-2xl"
      >
        {/* Header (Bottom-sheet handle on mobile) */}
        <div className="flex justify-center pt-2 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">
            {category === 'checkpoint' ? 'Select Base Model (Checkpoint / UNET)' : 'Add LoRA'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Base Filter */}
        <div className="space-y-2.5 border-b border-white/[0.08] p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search local ${category === 'checkpoint' ? 'checkpoints' : 'LoRAs'} or trigger words...`}
              className="h-9 w-full rounded-xl border border-white/10 bg-[#111214] pl-9 pr-3 text-xs text-white placeholder-gray-500 outline-none focus:border-white/25"
            />
          </div>
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {['all', ...baseModels].map((bm) => (
              <button
                key={bm}
                onClick={() => setBaseFilter(bm)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium ${
                  baseFilter === bm
                    ? 'bg-white text-[#111214]'
                    : 'bg-[#22242A] text-gray-300 hover:text-white'
                }`}
              >
                {bm === 'all' ? 'All' : bm}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Model Grid */}
        <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto p-3 sm:grid-cols-3 md:grid-cols-4">
          {filtered.map((m) => {
            const isSelected = selectedPaths.includes(m.relativePath);
            const preview = withMediaToken(m.previewUrl);
            return (
              <button
                key={m.id}
                onClick={() => {
                  onSelect(m);
                  if (category === 'checkpoint') onClose();
                }}
                className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                  isSelected
                    ? 'border-th-accent bg-[#231B1C] ring-1 ring-th-accent/60'
                    : 'border-white/[0.08] bg-[#1D1E23] hover:border-white/25'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#121316]">
                  {preview ? (
                    <img
                      src={preview}
                      alt={m.displayName}
                      className={`h-full w-full object-cover ${privacyBlur ? 'scale-110 blur-xl' : ''}`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2B1B2E] via-[#1B1D26] to-[#111214] font-mono text-[10px] uppercase tracking-wider text-white/35">
                      {m.baseModel}
                    </div>
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold text-th-teal backdrop-blur-sm">
                    {m.category === 'diffusion_model' ? `UNET · ${m.baseModel}` : m.baseModel}
                  </span>
                  {category === 'lora' &&
                    activeBaseModel &&
                    isBaseCompatible(m.baseModel, activeBaseModel) &&
                    !isSelected && (
                      <span className="absolute right-1.5 top-1.5 rounded bg-emerald-500/85 px-1.5 py-0.5 text-[9px] font-bold text-white">
                        Match
                      </span>
                    )}
                  {isSelected && (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-th-accent text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <div className="p-2">
                  <div className="truncate text-[11px] font-semibold text-white">
                    {m.displayName}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] text-gray-400">
                    <span>{formatBytes(m.sizeBytes)}</span>
                    {m.triggerWords.length > 0 && (
                      <span className="truncate text-th-teal">{m.triggerWords[0]}</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="col-span-full py-12 text-center text-xs text-gray-500">
              No models match &quot;{search}&quot;
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Plus, Sparkles, Star, Tag } from 'lucide-react';
import type { LocalModel } from '@matrixhub/shared';
import { withMediaToken } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';

const COVER_PALETTES = [
  'from-[#3B182F] via-[#1C1726] to-[#111214]',
  'from-[#2D1B3D] via-[#172133] to-[#111214]',
  'from-[#3A1E1B] via-[#1F1A22] to-[#111214]',
  'from-[#142F38] via-[#181D2B] to-[#111214]',
  'from-[#362415] via-[#1D1B22] to-[#111214]',
  'from-[#1E2B23] via-[#161E24] to-[#111214]',
];

function hashIndex(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h % COVER_PALETTES.length;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
  return `${(bytes / 1e3).toFixed(0)} KB`;
}

interface ModelCardProps {
  model: LocalModel;
  onSelect: (model: LocalModel) => void;
  onQuickUse: (model: LocalModel) => void;
  onToggleFavorite: (model: LocalModel) => void;
}

export const ModelCard: React.FC<ModelCardProps> = ({
  model,
  onSelect,
  onQuickUse,
  onToggleFavorite,
}) => {
  const privacyBlur = useAppStore((s) => s.privacyBlur);
  const preview = withMediaToken(model.previewUrl);
  const palette = COVER_PALETTES[hashIndex(model.id)];
  const badgeCategory =
    model.category === 'diffusion_model' ? 'DIFFUSION' : model.category.toUpperCase();

  return (
    <div
      onClick={() => onSelect(model)}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#1B1C20] transition duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:shadow-xl"
    >
      {/* Portrait 3:4 Cover */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#141518]">
        {preview ? (
          <img
            src={preview}
            alt={model.displayName}
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
              privacyBlur ? 'scale-110 blur-xl' : ''
            }`}
          />
        ) : (
          <div
            className={`relative flex h-full w-full flex-col justify-end bg-gradient-to-br ${palette} p-3`}
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 25% 25%, rgba(240,78,110,0.45), transparent 55%), radial-gradient(circle at 75% 75%, rgba(45,212,191,0.35), transparent 55%)',
              }}
            />
            <div className="relative mb-12 font-mono text-[11px] uppercase tracking-widest text-white/30">
              {model.baseModel}
            </div>
          </div>
        )}

        {/* Top gradient scrim */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/75 to-transparent" />

        {/* Bottom gradient scrim */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#111214] via-[#111214]/80 to-transparent" />

        {/* Top-left Type | BaseModel Badge */}
        <div className="absolute left-2 top-2 max-w-[78%] truncate rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-gray-100 backdrop-blur-md">
          <span className={model.category === 'lora' ? 'text-th-teal' : 'text-th-orange'}>
            {badgeCategory}
          </span>
          <span className="mx-1 text-white/30">|</span>
          <span>{model.baseModel}</span>
        </div>

        {/* Favorite Star */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(model);
          }}
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-gray-300 backdrop-blur-md transition hover:bg-black/80 hover:text-th-gold"
          aria-label="Favorite model"
        >
          <Star
            className={`h-3.5 w-3.5 ${model.favorite ? 'fill-th-gold text-th-gold' : ''}`}
          />
        </button>

        {/* Quick Use Button on hover / mobile bottom-right */}
        {(model.category === 'checkpoint' ||
          model.category === 'diffusion_model' ||
          model.category === 'lora') && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onQuickUse(model);
            }}
            className="absolute bottom-14 right-2 flex items-center gap-1 rounded-full bg-th-gradient px-2.5 py-1 text-[11px] font-semibold text-white opacity-95 shadow-lg transition hover:bg-th-gradient-hover sm:opacity-0 sm:group-hover:opacity-100"
          >
            {model.category === 'lora' ? (
              <>
                <Plus className="h-3 w-3" /> LoRA
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3" /> Run
              </>
            )}
          </button>
        )}

        {/* Bottom Overlay Info */}
        <div className="absolute inset-x-0 bottom-0 p-2.5">
          <div className="truncate text-xs font-semibold text-white" title={model.displayName}>
            {model.displayName}
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-gray-400 tabular-nums">
            <span>{formatBytes(model.sizeBytes)}</span>
            {model.triggerWords.length > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-gray-200">
                <Tag className="h-2.5 w-2.5 text-th-teal" />
                {model.triggerWords.length}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

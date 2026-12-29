import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  Sparkles,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { GalleryItem, ParsedGenerationMetadata } from '@matrixhub/shared';
import { withMediaToken } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

interface LightboxProps {
  item: {
    id: string;
    url: string;
    fileName: string;
    width?: number;
    height?: number;
    favorite?: boolean;
    sourceFolder?: string;
    metadata?: ParsedGenerationMetadata;
  } | null;
  positionLabel?: string;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onToggleFavorite?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export const ImageLightbox: React.FC<LightboxProps> = ({
  item,
  positionLabel,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onToggleFavorite,
  onDelete,
}) => {
  const { lang, privacyBlur, applyMetadataToStudio, sendImageToImg2Img, showToast } = useAppStore();
  const t = getT(lang);

  const [zoomed, setZoomed] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    setZoomed(false);
    setRevealed(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && hasPrev && onPrev) onPrev();
      else if (e.key === 'ArrowRight' && hasNext && onNext) onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, hasPrev, hasNext, onPrev, onNext, onClose]);

  if (!item) return null;

  const mediaUrl = withMediaToken(item.url) || item.url;
  const meta = item.metadata;
  const shouldBlur = privacyBlur && !revealed;

  const handleCopyPrompt = async () => {
    if (!meta?.prompt) return;
    await navigator.clipboard.writeText(meta.prompt);
    showToast('Prompt copied');
  };

  const handleSendImg2Img = async () => {
    try {
      const res = await fetch(mediaUrl);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          sendImageToImg2Img(reader.result);
          onClose();
        }
      };
      reader.readAsDataURL(blob);
    } catch {
      showToast('Unable to load image into Img2Img');
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    // Horizontal swipe threshold (> 52px and clearly horizontal)
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4 && !zoomed) {
      if (dx > 0 && hasPrev && onPrev) onPrev();
      else if (dx < 0 && hasNext && onNext) onNext();
    }
  };

  const actionFooter = (
    <div className="flex shrink-0 items-center justify-between border-t border-white/10 bg-[#18191D] px-4 py-3">
      <div className="flex items-center gap-2">
        {onToggleFavorite && (
          <button
            onClick={() => onToggleFavorite(item.id)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#22242A] text-gray-200 hover:bg-[#2C2E36]"
            aria-label="Favorite"
          >
            <Star
              className={`h-4 w-4 ${item.favorite ? 'fill-th-gold text-th-gold' : ''}`}
            />
          </button>
        )}
        {onDelete && (
          <button
            onClick={() => {
              onDelete(item.id);
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#22242A] text-red-400 hover:bg-red-500/20"
            aria-label="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        <button
          onClick={() => setZoomed((z) => !z)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#22242A] text-gray-200 hover:bg-[#2C2E36]"
          title={zoomed ? 'Fit image' : 'Zoom 2x'}
        >
          {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
        </button>
      </div>

      <a
        href={mediaUrl}
        download={item.fileName}
        className="flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-medium text-white hover:bg-white/20"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{t.download}</span>
      </a>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 backdrop-blur-md sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#16171B] shadow-2xl"
      >
        {/* Mobile Sticky Header (never overlapped by image) */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#18191D] px-4 py-2.5 md:hidden">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-xs font-semibold text-white">{item.fileName}</span>
              {positionLabel && (
                <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-gray-300 tabular-nums">
                  {positionLabel}
                </span>
              )}
            </div>
            <div className="text-[11px] text-gray-400 tabular-nums">
              {item.width && item.height ? `${item.width} × ${item.height}` : 'Local Output'}
              {item.sourceFolder ? ` · ${item.sourceFolder}` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded-full bg-white/10 p-1.5 text-gray-200 hover:bg-white/20 hover:text-white"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: Single vertical scroll on mobile; split-pane on desktop */}
        <div className="min-h-0 flex-1 overflow-y-auto md:flex md:flex-row md:overflow-hidden">
          {/* Swipeable & Zoomable Image Canvas */}
          <div
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            className="relative flex shrink-0 items-center justify-center overflow-auto bg-[#0D0E10] p-3 md:min-w-0 md:flex-1"
          >
            <img
              src={mediaUrl}
              alt={item.fileName}
              onClick={() => {
                if (shouldBlur) setRevealed(true);
                else setZoomed((z) => !z);
              }}
              className={`block rounded-lg object-contain transition duration-200 ${
                zoomed
                  ? 'max-h-none w-[175%] max-w-none cursor-zoom-out'
                  : 'max-h-[48dvh] w-auto max-w-full cursor-zoom-in md:max-h-[82vh]'
              } ${shouldBlur ? 'scale-105 blur-2xl' : ''}`}
            />

            {shouldBlur && (
              <button
                onClick={() => setRevealed(true)}
                className="absolute inset-0 m-auto flex h-10 w-fit items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-4 text-xs font-medium text-white backdrop-blur-md"
              >
                <Eye className="h-4 w-4 text-th-teal" />
                <span>Tap to reveal</span>
              </button>
            )}

            {/* Prev / Next Navigation Buttons */}
            {hasPrev && onPrev && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onPrev();
                }}
                className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition hover:bg-black/85"
                aria-label="Previous image"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            {hasNext && onNext && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onNext();
                }}
                className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition hover:bg-black/85"
                aria-label="Next image"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Metadata & Actions Sidebar */}
          <div className="flex w-full flex-col border-t border-white/10 bg-[#18191D] md:w-[340px] md:shrink-0 md:border-l md:border-t-0">
            {/* Desktop Header */}
            <div className="hidden items-center justify-between border-b border-white/10 px-4 py-3 md:flex">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-semibold text-white">{item.fileName}</span>
                  {positionLabel && (
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-gray-300 tabular-nums">
                      {positionLabel}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-gray-400 tabular-nums">
                  {item.width && item.height ? `${item.width} × ${item.height}` : 'Local Output'}
                  {item.sourceFolder ? ` · ${item.sourceFolder}` : ''}
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4 text-xs md:flex-1 md:overflow-y-auto">
              {/* Primary Actions */}
              <div className="grid grid-cols-2 gap-2">
                {meta && (
                  <button
                    onClick={() => {
                      applyMetadataToStudio(meta);
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-th-gradient py-2.5 font-semibold text-white shadow-md hover:bg-th-gradient-hover"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{t.remix}</span>
                  </button>
                )}
                <button
                  onClick={handleSendImg2Img}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#22242A] py-2.5 font-medium text-gray-100 hover:bg-[#2C2E36] ${
                    !meta ? 'col-span-2' : ''
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5 text-th-teal" />
                  <span>{t.sendImg2Img}</span>
                </button>
              </div>

              {/* Metadata Details */}
              {meta?.prompt ? (
                <>
                  <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-gray-400">
                      <span>Prompt</span>
                      <button
                        onClick={handleCopyPrompt}
                        className="flex items-center gap-1 text-th-teal hover:underline"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </div>
                    <p className="max-h-40 overflow-y-auto break-words whitespace-pre-wrap text-[11px] leading-relaxed text-gray-200">
                      {meta.prompt}
                    </p>
                  </div>

                  {meta.negativePrompt && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-3">
                      <div className="mb-1 text-[11px] font-medium text-gray-400">
                        Negative Prompt
                      </div>
                      <p className="max-h-28 overflow-y-auto break-words whitespace-pre-wrap text-[11px] leading-relaxed text-gray-400">
                        {meta.negativePrompt}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {meta.checkpoint && (
                      <div className="col-span-2 rounded-lg bg-[#111214] p-2">
                        <div className="text-[10px] text-gray-500">Checkpoint</div>
                        <div className="truncate font-medium text-gray-200">{meta.checkpoint}</div>
                      </div>
                    )}
                    {meta.sampler && (
                      <div className="rounded-lg bg-[#111214] p-2">
                        <div className="text-[10px] text-gray-500">Sampler</div>
                        <div className="truncate font-medium text-gray-200">{meta.sampler}</div>
                      </div>
                    )}
                    {meta.steps && (
                      <div className="rounded-lg bg-[#111214] p-2 tabular-nums">
                        <div className="text-[10px] text-gray-500">Steps / CFG</div>
                        <div className="font-medium text-gray-200">
                          {meta.steps} / {meta.cfgScale ?? '—'}
                        </div>
                      </div>
                    )}
                    {meta.seed !== undefined && (
                      <div className="col-span-2 rounded-lg bg-[#111214] p-2 tabular-nums">
                        <div className="text-[10px] text-gray-500">Seed</div>
                        <div className="font-mono text-gray-200">{meta.seed}</div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-3 text-gray-400">
                  No embedded A1111 or ComfyUI generation parameters found in this image.
                </div>
              )}
            </div>

            {/* Desktop Bottom Bar */}
            <div className="hidden md:block">{actionFooter}</div>
          </div>
        </div>

        {/* Mobile Sticky Bottom Bar */}
        <div className="md:hidden">{actionFooter}</div>
      </div>
    </div>
  );
};

export type GalleryLightboxItem = GalleryItem;

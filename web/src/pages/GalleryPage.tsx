import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  CheckSquare,
  Columns2,
  FolderSync,
  Grid3x3,
  Loader2,
  Search,
  Shuffle,
  Sparkles,
  Square,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { GalleryItem } from '@matrixhub/shared';
import { api, withMediaToken } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { getT } from '../i18n/translations';
import { ImageLightbox } from '../components/gallery/ImageLightbox';

const PAGE_SIZE = 48;
const COLS_STORAGE_KEY = 'matrixhub_gallery_cols';
type GallerySort = 'newest' | 'oldest' | 'size_desc' | 'name_asc' | 'random';
type GalleryCols = 1 | 2 | 3;

export const GalleryPage: React.FC = () => {
  const {
    gallery: initialGallery,
    galleryTotal: initialTotal,
    gallerySources,
    globalSearch,
    lang,
    privacyBlur,
    applyMetadataToStudio,
    refreshGallery,
    showToast,
  } = useAppStore();

  const t = getT(lang);
  const [localSearch, setLocalSearch] = useState(globalSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(globalSearch);
  const [sortBy, setSortBy] = useState<GallerySort>('newest');
  const [randomSeed, setRandomSeed] = useState<number>(() => Math.floor(Math.random() * 999999) + 1);
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [favOnly, setFavOnly] = useState(false);
  const [cols, setCols] = useState<GalleryCols>(() => {
    const saved = Number(localStorage.getItem(COLS_STORAGE_KEY));
    return saved === 1 || saved === 3 ? saved : 2;
  });
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);

  const [items, setItems] = useState<GalleryItem[]>(initialGallery);
  const [total, setTotal] = useState<number>(initialTotal || initialGallery.length);
  const [sources, setSources] = useState<string[]>(gallerySources);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const setViewCols = (next: GalleryCols) => {
    setCols(next);
    localStorage.setItem(COLS_STORAGE_KEY, String(next));
  };

  useEffect(() => {
    setLocalSearch(globalSearch);
  }, [globalSearch]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(localSearch.trim()), 220);
    return () => clearTimeout(timer);
  }, [localSearch]);

  const loadPage = useCallback(
    async (offset: number, append: boolean) => {
      setLoadingMore(true);
      try {
        const res = await api.listGallery({
          search: debouncedSearch || undefined,
          favorites: favOnly || undefined,
          source: sourceFilter !== 'all' ? sourceFilter : undefined,
          sort: sortBy,
          seed: sortBy === 'random' ? randomSeed : undefined,
          offset,
          limit: PAGE_SIZE,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotal(res.total);
        if (res.sources.length > 0) setSources(res.sources);
      } finally {
        setLoadingMore(false);
      }
    },
    [debouncedSearch, favOnly, sourceFilter, sortBy, randomSeed]
  );

  useEffect(() => {
    void loadPage(0, false);
  }, [loadPage]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore && items.length < total) {
          void loadPage(items.length, true);
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [items.length, total, loadingMore, loadPage]);

  // Lazily fetch PNG metadata if opening an older image (>500th)
  useEffect(() => {
    if (lightboxIdx === null) return;
    const current = items[lightboxIdx];
    if (!current || current.metadata) return;
    void api
      .getGalleryItem(current.id)
      .then((res) => {
        if (res.item?.metadata) {
          setItems((prev) => prev.map((x) => (x.id === res.item.id ? res.item : x)));
        }
      })
      .catch(() => {});
  }, [lightboxIdx, items]);

  const handleRescan = async () => {
    setRefreshing(true);
    try {
      await api.rescan();
      await refreshGallery();
      await loadPage(0, false);
      showToast(lang === 'zh-TW' ? '作品庫已重新掃描' : 'Gallery refreshed');
    } finally {
      setRefreshing(false);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const handleBatchFavorite = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBatchBusy(true);
    try {
      await api.batchFavoriteGallery(ids, true);
      const idSet = new Set(ids);
      setItems((prev) => prev.map((x) => (idSet.has(x.id) ? { ...x, favorite: true } : x)));
      showToast(lang === 'zh-TW' ? `已收藏 ${ids.length} 張` : `Favorited ${ids.length}`);
      exitSelectMode();
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!window.confirm(t.confirmBatchDelete(ids.length))) return;
    setBatchBusy(true);
    try {
      const res = await api.batchDeleteGallery(ids);
      const idSet = new Set(ids);
      setItems((prev) => prev.filter((x) => !idSet.has(x.id)));
      setTotal((n) => Math.max(0, n - res.deleted));
      showToast(lang === 'zh-TW' ? `已刪除 ${res.deleted} 張` : `Deleted ${res.deleted}`);
      exitSelectMode();
    } finally {
      setBatchBusy(false);
    }
  };

  const activeLightboxItem = lightboxIdx !== null ? items[lightboxIdx] || null : null;

  const gridClass =
    cols === 1
      ? 'mx-auto mt-4 max-w-xl space-y-4'
      : cols === 3
        ? 'mt-4 columns-3 gap-2 space-y-2 sm:columns-4 lg:columns-6'
        : 'mt-4 columns-2 gap-3 space-y-3 sm:columns-3 lg:columns-4 xl:columns-5';

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-white">{t.navGallery}</h1>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-gray-300 tabular-nums">
            {total.toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* 3-Way Easy Watch View Switcher */}
          <div className="flex items-center rounded-full border border-white/10 bg-[#1D1E23] p-0.5">
            {(
              [
                { mode: 1 as GalleryCols, icon: Square, label: t.viewSingle },
                { mode: 2 as GalleryCols, icon: Columns2, label: t.viewGrid2 },
                { mode: 3 as GalleryCols, icon: Grid3x3, label: t.viewGrid3 },
              ]
            ).map(({ mode, icon: Icon, label }) => (
              <button
                key={mode}
                onClick={() => setViewCols(mode)}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                  cols === mode ? 'bg-white text-[#111214]' : 'text-gray-400 hover:text-white'
                }`}
                title={label}
                aria-label={label}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <button
            onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              selectMode
                ? 'border-th-accent bg-th-accent/20 text-white'
                : 'border-white/10 bg-[#1D1E23] text-gray-200 hover:bg-[#25272E]'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5 text-th-orange" />
            <span className="hidden sm:inline">{selectMode ? t.cancel : t.selectMode}</span>
          </button>

          <button
            onClick={handleRescan}
            disabled={refreshing}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#1D1E23] text-gray-200 hover:bg-[#25272E] sm:w-auto sm:gap-1.5 sm:px-3"
            title={t.rescan}
          >
            <FolderSync className={`h-3.5 w-3.5 text-th-teal ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden text-xs font-medium sm:inline">{t.rescan}</span>
          </button>
        </div>
      </div>

      {/* Dedicated Gallery Search Bar + Sort Selector */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t.gallerySearchPlaceholder}
            className="h-10 w-full rounded-xl border border-white/10 bg-[#1B1C20] pl-9 pr-8 text-xs text-white placeholder-gray-500 outline-none transition focus:border-white/25 focus:bg-[#22242A]"
          />
          {localSearch && (
            <button
              onClick={() => setLocalSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-gray-400 hover:text-white"
              aria-label={t.clear}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex flex-1 items-center sm:flex-initial">
            <ArrowDownUp className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-th-teal" />
            <select
              value={sortBy}
              onChange={(e) => {
                const next = e.target.value as GallerySort;
                setSortBy(next);
                if (next === 'random') {
                  setRandomSeed(Math.floor(Math.random() * 999999) + 1);
                }
              }}
              className="h-10 w-full appearance-none rounded-xl border border-white/10 bg-[#1B1C20] pl-8 pr-7 text-xs font-medium text-gray-100 outline-none focus:border-white/25 sm:w-44"
            >
              <option value="newest">{t.sortNewest}</option>
              <option value="oldest">{t.sortOldest}</option>
              <option value="size_desc">{t.sortLargest}</option>
              <option value="name_asc">{t.sortNameAsc}</option>
              <option value="random">{t.sortShuffle}</option>
            </select>
          </div>

          {sortBy === 'random' && (
            <button
              onClick={() => setRandomSeed(Math.floor(Math.random() * 999999) + 1)}
              className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-[#1B1C20] px-3 text-xs font-medium text-th-teal hover:bg-[#25272E]"
              title={t.reshuffle}
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>{t.reshuffle}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          onClick={() => {
            setSourceFilter('all');
            setFavOnly(false);
          }}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
            sourceFilter === 'all' && !favOnly
              ? 'bg-white text-[#111214]'
              : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E]'
          }`}
        >
          {t.all}
        </button>

        <button
          onClick={() => setFavOnly((v) => !v)}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
            favOnly
              ? 'bg-th-gold text-[#111214]'
              : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E]'
          }`}
        >
          <Star className="h-3 w-3" /> {t.favorites}
        </button>

        {sources.map((src) => (
          <button
            key={src}
            onClick={() => setSourceFilter(src)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              sourceFilter === src
                ? 'bg-white text-[#111214]'
                : 'bg-[#1B1C20] text-gray-300 hover:bg-[#25272E]'
            }`}
          >
            {src}
          </button>
        ))}
      </div>

      {/* Easy Watch Gallery Grid */}
      {items.length === 0 && !loadingMore ? (
        <div className="mt-14 rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center text-xs text-gray-400">
          {debouncedSearch ? t.noGalleryMatch(debouncedSearch) : t.noGalleryImages}
        </div>
      ) : (
        <div className={gridClass}>
          {items.map((item, idx) => {
            const thumbSrc = withMediaToken(cols === 1 ? item.url : item.thumbnailUrl || item.url) || item.url;
            const ratioStyle =
              cols !== 1 && item.width && item.height
                ? { aspectRatio: `${item.width} / ${item.height}` }
                : undefined;
            const isSelected = selectedIds.has(item.id);

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (selectMode) toggleSelectId(item.id);
                  else setLightboxIdx(idx);
                }}
                style={ratioStyle}
                className={`group relative break-inside-avoid cursor-pointer overflow-hidden rounded-xl border bg-[#1B1C20] transition ${
                  isSelected
                    ? 'border-th-accent ring-2 ring-th-accent/60'
                    : 'border-white/[0.08]'
                }`}
              >
                <img
                  src={thumbSrc}
                  alt={item.fileName}
                  loading="lazy"
                  decoding="async"
                  className={`block h-auto w-full object-cover transition duration-300 ${
                    cols !== 3 ? 'group-hover:scale-[1.02]' : ''
                  } ${privacyBlur ? 'scale-110 blur-xl' : ''}`}
                />

                {/* Multi-select checkbox badge */}
                {selectMode && (
                  <div
                    className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border text-white shadow ${
                      isSelected
                        ? 'border-th-accent bg-th-accent'
                        : 'border-white/60 bg-black/55 backdrop-blur-sm'
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                  </div>
                )}

                {/* Star indicator / toggle */}
                {!selectMode && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      const res = await api.toggleGalleryFavorite(item.id);
                      setItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, favorite: res.favorite } : x))
                      );
                    }}
                    className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-gray-200 backdrop-blur-md transition ${
                      item.favorite ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    aria-label={t.favorites}
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${item.favorite ? 'fill-th-gold text-th-gold' : ''}`}
                    />
                  </button>
                )}

                {/* Single-column Easy Watch persistent bottom strip (IG-style) */}
                {cols === 1 && !selectMode && (
                  <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#18191D] px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-gray-100">
                        {item.metadata?.prompt || item.fileName}
                      </p>
                      <p className="text-[10px] text-gray-400 tabular-nums">
                        {item.width && item.height ? `${item.width}×${item.height}` : item.sourceFolder}
                        {item.metadata?.checkpoint ? ` · ${item.metadata.checkpoint}` : ''}
                      </p>
                    </div>
                    {item.metadata && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          applyMetadataToStudio(item.metadata!);
                        }}
                        className="flex shrink-0 items-center gap-1 rounded-full bg-th-gradient px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        <Sparkles className="h-3 w-3" /> {t.remix}
                      </button>
                    )}
                  </div>
                )}

                {/* 2-Col subtle overlay */}
                {cols === 2 && !selectMode && (
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/80 via-black/30 to-transparent p-2 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                    <p className="min-w-0 truncate pr-1.5 text-[10px] font-medium text-white/90">
                      {item.metadata?.checkpoint || item.fileName}
                    </p>
                    {item.metadata && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          applyMetadataToStudio(item.metadata!);
                        }}
                        className="flex shrink-0 items-center gap-0.5 rounded-full bg-th-gradient px-2 py-0.5 text-[10px] font-semibold text-white"
                      >
                        <Sparkles className="h-2.5 w-2.5" /> {t.remix}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Infinite Scroll Trigger */}
      <div ref={sentinelRef} className="flex items-center justify-center py-6 text-xs text-gray-500">
        {loadingMore ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-4 w-4 animate-spin text-th-teal" /> {t.loadingMore}
          </span>
        ) : items.length < total ? (
          <button
            onClick={() => void loadPage(items.length, true)}
            className="rounded-full border border-white/10 bg-[#1B1C20] px-4 py-1.5 text-gray-300 hover:text-white"
          >
            {t.loadMore(items.length, total)}
          </button>
        ) : items.length > 0 ? (
          <span>{t.showingAll(items.length, total)}</span>
        ) : null}
      </div>

      {/* Floating Batch Action Bar */}
      {selectMode && (
        <div className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl border border-white/15 bg-[#1B1C22]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-xl md:bottom-5">
          <span className="text-xs font-semibold text-white tabular-nums">
            {t.selectedCount(selectedIds.size)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleBatchFavorite}
              disabled={batchBusy || selectedIds.size === 0}
              className="flex items-center gap-1 rounded-xl bg-th-gold/20 px-3 py-1.5 text-xs font-medium text-th-gold disabled:opacity-40"
            >
              <Star className="h-3.5 w-3.5" /> {t.favoriteSelected}
            </button>
            <button
              onClick={handleBatchDelete}
              disabled={batchBusy || selectedIds.size === 0}
              className="flex items-center gap-1 rounded-xl bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-300 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" /> {t.deleteSelected}
            </button>
            <button
              onClick={exitSelectMode}
              className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs text-gray-200"
            >
              {t.cancel}
            </button>
          </div>
        </div>
      )}

      <ImageLightbox
        item={activeLightboxItem}
        positionLabel={lightboxIdx !== null ? `${lightboxIdx + 1} / ${items.length}` : undefined}
        hasPrev={lightboxIdx !== null && lightboxIdx > 0}
        hasNext={lightboxIdx !== null && lightboxIdx < items.length - 1}
        onPrev={() => setLightboxIdx((i) => (i !== null && i > 0 ? i - 1 : i))}
        onNext={() => setLightboxIdx((i) => (i !== null && i < items.length - 1 ? i + 1 : i))}
        onClose={() => setLightboxIdx(null)}
        onToggleFavorite={async (id) => {
          const res = await api.toggleGalleryFavorite(id);
          setItems((prev) =>
            prev.map((x) => (x.id === id ? { ...x, favorite: res.favorite } : x))
          );
        }}
        onDelete={async (id) => {
          await api.deleteGalleryItem(id);
          setItems((prev) => prev.filter((x) => x.id !== id));
          setTotal((n) => Math.max(0, n - 1));
          setLightboxIdx(null);
          showToast(lang === 'zh-TW' ? '圖片已刪除' : 'Image deleted');
        }}
      />
    </div>
  );
};

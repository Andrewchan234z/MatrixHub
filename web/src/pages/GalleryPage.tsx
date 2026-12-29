import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  FolderSync,
  Loader2,
  Search,
  Shuffle,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { GalleryItem } from '@matrixhub/shared';
import { api, withMediaToken } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { getT } from '../i18n/translations';
import { ImageLightbox } from '../components/gallery/ImageLightbox';

const PAGE_SIZE = 48;
type GallerySort = 'newest' | 'oldest' | 'size_desc' | 'name_asc' | 'random';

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
  const [items, setItems] = useState<GalleryItem[]>(initialGallery);
  const [total, setTotal] = useState<number>(initialTotal || initialGallery.length);
  const [sources, setSources] = useState<string[]>(gallerySources);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Sync top-bar global search into local Gallery search
  useEffect(() => {
    setLocalSearch(globalSearch);
  }, [globalSearch]);

  // Debounce search input (220ms) for smooth mobile typing across up to 30,000 images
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

  // Fetch page 0 whenever search, sort, or filters change
  useEffect(() => {
    void loadPage(0, false);
  }, [loadPage]);

  // Infinite scroll sentinel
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

  // Lazily fetch PNG metadata if opening an older image (>500th) whose metadata wasn't parsed eagerly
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

  const activeLightboxItem = lightboxIdx !== null ? items[lightboxIdx] || null : null;

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-bold text-white">{t.navGallery}</h1>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-gray-300 tabular-nums">
            {total.toLocaleString()}
          </span>
        </div>

        <button
          onClick={handleRescan}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1D1E23] px-3.5 py-1.5 text-xs font-medium text-gray-200 hover:bg-[#25272E]"
        >
          <FolderSync className={`h-3.5 w-3.5 text-th-teal ${refreshing ? 'animate-spin' : ''}`} />
          <span>{t.rescan}</span>
        </button>
      </div>

      {/* Dedicated Gallery Search Bar + Sort Selector (Works smoothly on Android & Desktop) */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={
              lang === 'zh-TW'
                ? '搜尋提示詞、模型名稱、種子或檔名...'
                : 'Search prompts, checkpoints, seeds, or filenames...'
            }
            className="h-10 w-full rounded-xl border border-white/10 bg-[#1B1C20] pl-9 pr-8 text-xs text-white placeholder-gray-500 outline-none transition focus:border-white/25 focus:bg-[#22242A]"
          />
          {localSearch && (
            <button
              onClick={() => setLocalSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-gray-400 hover:text-white"
              aria-label="Clear search"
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
              <option value="newest">{lang === 'zh-TW' ? '排序：最新優先' : 'Sort: Newest'}</option>
              <option value="oldest">{lang === 'zh-TW' ? '排序：最舊優先' : 'Sort: Oldest'}</option>
              <option value="size_desc">
                {lang === 'zh-TW' ? '排序：檔案大小 (大→小)' : 'Sort: Largest File'}
              </option>
              <option value="name_asc">
                {lang === 'zh-TW' ? '排序：檔名 (A → Z)' : 'Sort: Name (A–Z)'}
              </option>
              <option value="random">{lang === 'zh-TW' ? '排序：隨機洗牌' : 'Sort: Shuffle'}</option>
            </select>
          </div>

          {sortBy === 'random' && (
            <button
              onClick={() => setRandomSeed(Math.floor(Math.random() * 999999) + 1)}
              className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-[#1B1C20] px-3 text-xs font-medium text-th-teal hover:bg-[#25272E]"
              title="Reshuffle"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>{lang === 'zh-TW' ? '再洗牌' : 'Shuffle'}</span>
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
          <Star className="h-3 w-3" /> {lang === 'zh-TW' ? '收藏' : 'Favorites'}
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

      {/* Fast WebP Masonry Grid */}
      {items.length === 0 && !loadingMore ? (
        <div className="mt-14 rounded-2xl border border-dashed border-white/10 bg-[#18191D] py-16 text-center text-xs text-gray-400">
          {debouncedSearch
            ? lang === 'zh-TW'
              ? `找不到符合「${debouncedSearch}」的圖片`
              : `No images match "${debouncedSearch}"`
            : lang === 'zh-TW'
              ? '目前還沒有圖片。'
              : 'No images found in your local outputs yet.'}
        </div>
      ) : (
        <div className="mt-4 columns-2 gap-3 space-y-3 sm:columns-3 lg:columns-4 xl:columns-5">
          {items.map((item, idx) => {
            const thumbSrc = withMediaToken(item.thumbnailUrl || item.url) || item.url;
            const ratioStyle =
              item.width && item.height ? { aspectRatio: `${item.width} / ${item.height}` } : undefined;
            return (
              <div
                key={item.id}
                onClick={() => setLightboxIdx(idx)}
                style={ratioStyle}
                className="group relative break-inside-avoid cursor-pointer overflow-hidden rounded-xl border border-white/[0.08] bg-[#1B1C20]"
              >
                <img
                  src={thumbSrc}
                  alt={item.fileName}
                  loading="lazy"
                  decoding="async"
                  className={`block h-auto w-full object-cover transition duration-300 group-hover:scale-[1.03] ${
                    privacyBlur ? 'scale-110 blur-xl' : ''
                  }`}
                />

                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    const res = await api.toggleGalleryFavorite(item.id);
                    setItems((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, favorite: res.favorite } : x))
                    );
                  }}
                  className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-gray-200 opacity-0 backdrop-blur-md transition group-hover:opacity-100"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${item.favorite ? 'fill-th-gold text-th-gold' : ''}`}
                  />
                </button>

                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/85 via-black/35 to-transparent p-2.5 opacity-0 transition group-hover:opacity-100">
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-[11px] font-medium text-white">
                      {item.metadata?.prompt || item.fileName}
                    </p>
                    <p className="text-[10px] text-gray-400">
                      {item.width && item.height
                        ? `${item.width}×${item.height}`
                        : item.sourceFolder}
                    </p>
                  </div>
                  {item.metadata && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        applyMetadataToStudio(item.metadata!);
                      }}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-th-gradient px-2.5 py-1 text-[10px] font-semibold text-white"
                    >
                      <Sparkles className="h-2.5 w-2.5" /> {t.remix}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Infinite Scroll Trigger */}
      <div ref={sentinelRef} className="flex items-center justify-center py-6 text-xs text-gray-500">
        {loadingMore ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-4 w-4 animate-spin text-th-teal" />{' '}
            {lang === 'zh-TW' ? '載入更多中...' : 'Loading more...'}
          </span>
        ) : items.length < total ? (
          <button
            onClick={() => void loadPage(items.length, true)}
            className="rounded-full border border-white/10 bg-[#1B1C20] px-4 py-1.5 text-gray-300 hover:text-white"
          >
            {lang === 'zh-TW'
              ? `載入更多 (${items.length} / ${total})`
              : `Load more (${items.length} / ${total})`}
          </button>
        ) : items.length > 0 ? (
          <span>
            {lang === 'zh-TW'
              ? `已顯示全部 ${items.length} / ${total} 張`
              : `Showing all ${items.length} of ${total} images`}
          </span>
        ) : null}
      </div>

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

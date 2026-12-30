import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { GalleryItem } from '@matrixhub/shared';
import { GENERATED_DIR, readJsonState, writeJsonState } from '../config.js';
import { inspectPngFile, type PngInspection } from './pngMetadata.js';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const GALLERY_FAVORITES_FILE = 'favorite-gallery.json';

interface CachedInspection {
  mtimeMs: number;
  inspection: PngInspection;
}

export class GalleryScanner {
  private items: GalleryItem[] = [];
  private filePaths = new Map<string, string>();
  private metaCache = new Map<string, CachedInspection>();
  private favorites: Set<string>;

  constructor() {
    this.favorites = new Set(readJsonState<string[]>(GALLERY_FAVORITES_FILE, []));
  }

  refresh(dataDir: string): GalleryItem[] {
    const roots: Array<{ dir: string; label: string }> = [
      { dir: GENERATED_DIR, label: 'MatrixHub' },
    ];

    if (dataDir) {
      const packagesDir = path.join(dataDir, 'Packages');
      if (fs.existsSync(packagesDir)) {
        try {
          for (const pkg of fs.readdirSync(packagesDir, { withFileTypes: true })) {
            if (!pkg.isDirectory()) continue;
            for (const sub of ['output', 'outputs']) {
              const candidate = path.join(packagesDir, pkg.name, sub);
              if (fs.existsSync(candidate)) {
                roots.push({ dir: candidate, label: pkg.name });
              }
            }
          }
        } catch {
          // Ignore unreadable packages dir
        }
      }
      const smImages = path.join(dataDir, 'Images');
      if (fs.existsSync(smImages)) {
        roots.push({ dir: smImages, label: 'StabilityMatrix' });
      }
    }

    const rawFiles: Array<{
      fullPath: string;
      realPath: string;
      rootDir: string;
      label: string;
      fileName: string;
      ext: string;
      sizeBytes: number;
      mtimeMs: number;
    }> = [];
    const seenPaths = new Set<string>();

    const walk = (dir: string, rootDir: string, label: string, depth = 0) => {
      if (depth > 6 || rawFiles.length >= 50000) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (rawFiles.length >= 50000) break;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name.startsWith('.') || entry.name === 'temp') continue;
          walk(fullPath, rootDir, label, depth + 1);
          continue;
        }

        const ext = path.extname(entry.name).toLowerCase();
        if (!IMAGE_EXTENSIONS.has(ext)) continue;

        let realPath: string;
        try {
          realPath = fs.realpathSync(fullPath);
        } catch {
          realPath = path.resolve(fullPath);
        }
        if (seenPaths.has(realPath)) continue;
        seenPaths.add(realPath);

        let stat: fs.Stats;
        try {
          stat = fs.statSync(realPath);
        } catch {
          continue;
        }

        rawFiles.push({
          fullPath,
          realPath,
          rootDir,
          label,
          fileName: entry.name,
          ext,
          sizeBytes: stat.size,
          mtimeMs: stat.mtimeMs,
        });
      }
    };

    for (const root of roots) {
      if (fs.existsSync(root.dir)) {
        walk(root.dir, root.dir, root.label);
      }
    }

    // Sort ALL discovered images newest-first BEFORE parsing metadata or capping
    rawFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);

    const found: GalleryItem[] = [];
    const pathMap = new Map<string, string>();
    const MAX_GALLERY_ITEMS = 30000;

    for (let i = 0; i < Math.min(rawFiles.length, MAX_GALLERY_ITEMS); i++) {
      const f = rawFiles[i];
      const id = crypto.createHash('sha1').update(f.realPath).digest('hex').slice(0, 14);
      const rel = path.relative(f.rootDir, f.fullPath).replace(/\\/g, '/');

      let inspection: PngInspection = {};
      if (f.ext === '.png') {
        const cached = this.metaCache.get(f.realPath);
        if (cached && cached.mtimeMs === f.mtimeMs) {
          inspection = cached.inspection;
        } else if (i < 500) {
          // Parse newest 500 eagerly; older items parse lazily on tap so 30,000 images stay fast
          inspection = inspectPngFile(f.realPath);
          this.metaCache.set(f.realPath, { mtimeMs: f.mtimeMs, inspection });
        }
      }

      pathMap.set(id, f.realPath);
      found.push({
        id,
        fileName: f.fileName,
        relativePath: rel,
        sourceFolder: f.label,
        url: `/media/gallery/${id}`,
        thumbnailUrl: `/media/gallery-thumb/${id}`,
        sizeBytes: f.sizeBytes,
        createdAt: new Date(f.mtimeMs).toISOString(),
        width: inspection.width,
        height: inspection.height,
        favorite: this.favorites.has(id),
        metadata: inspection.metadata,
      });
    }

    this.items = found;
    this.filePaths = pathMap;
    return this.items;
  }

  /**
   * Immediately registers a freshly generated image path so /media/gallery/:id
   * never 404s even before a full directory rescan finishes.
   */
  registerFile(filePath: string, sourceFolder = 'ComfyUI'): GalleryItem | null {
    try {
      const realPath = fs.realpathSync(filePath);
      const stat = fs.statSync(realPath);
      const id = crypto.createHash('sha1').update(realPath).digest('hex').slice(0, 14);
      const fileName = path.basename(realPath);
      const ext = path.extname(fileName).toLowerCase();
      let inspection: PngInspection = {};
      if (ext === '.png') {
        inspection = inspectPngFile(realPath);
        this.metaCache.set(realPath, { mtimeMs: stat.mtimeMs, inspection });
      }
      this.filePaths.set(id, realPath);
      const item: GalleryItem = {
        id,
        fileName,
        relativePath: fileName,
        sourceFolder,
        url: `/media/gallery/${id}`,
        thumbnailUrl: `/media/gallery-thumb/${id}`,
        sizeBytes: stat.size,
        createdAt: new Date(stat.mtimeMs).toISOString(),
        width: inspection.width,
        height: inspection.height,
        favorite: this.favorites.has(id),
        metadata: inspection.metadata,
      };
      this.items = [item, ...this.items.filter((x) => x.id !== id)];
      return item;
    } catch {
      return null;
    }
  }

  list(filter?: {
    search?: string;
    favoritesOnly?: boolean;
    source?: string;
    sort?: 'newest' | 'oldest' | 'size_desc' | 'name_asc' | 'random';
    seed?: number;
    offset?: number;
    limit?: number;
  }): { items: GalleryItem[]; total: number; sources: string[] } {
    const sourceSet = new Set<string>();
    for (const item of this.items) sourceSet.add(item.sourceFolder);

    let result = this.items.map((item) => ({
      ...item,
      favorite: this.favorites.has(item.id),
    }));

    if (filter?.favoritesOnly) {
      result = result.filter((i) => i.favorite);
    }
    if (filter?.source && filter.source !== 'all') {
      result = result.filter((i) => i.sourceFolder === filter.source);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      result = result.filter(
        (i) =>
          i.fileName.toLowerCase().includes(q) ||
          i.relativePath.toLowerCase().includes(q) ||
          i.metadata?.prompt?.toLowerCase().includes(q) ||
          i.metadata?.negativePrompt?.toLowerCase().includes(q) ||
          i.metadata?.checkpoint?.toLowerCase().includes(q) ||
          (i.metadata?.seed !== undefined && String(i.metadata.seed).includes(q))
      );
    }

    const sortMode = filter?.sort || 'newest';
    if (sortMode === 'oldest') {
      result.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } else if (sortMode === 'size_desc') {
      result.sort((a, b) => b.sizeBytes - a.sizeBytes);
    } else if (sortMode === 'name_asc') {
      result.sort((a, b) => a.fileName.localeCompare(b.fileName));
    } else if (sortMode === 'random') {
      // Deterministic Fisher-Yates shuffle using client-provided seed so pagination stays consistent
      let s = (filter?.seed || 1337) >>> 0;
      const rand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
    } else {
      result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const total = result.length;
    const offset = Math.max(0, filter?.offset ?? 0);
    const limit = filter?.limit && filter.limit > 0 ? Math.min(200, filter.limit) : total;
    const sliced = result.slice(offset, offset + limit);

    return {
      items: sliced,
      total,
      sources: Array.from(sourceSet).sort(),
    };
  }

  getItemWithMetadata(id: string): GalleryItem | null {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx < 0) return null;
    const item = this.items[idx];
    const filePath = this.filePaths.get(id);
    if (filePath && !item.metadata && path.extname(filePath).toLowerCase() === '.png') {
      try {
        const stat = fs.statSync(filePath);
        const inspection = inspectPngFile(filePath);
        this.metaCache.set(filePath, { mtimeMs: stat.mtimeMs, inspection });
        this.items[idx] = {
          ...item,
          width: inspection.width ?? item.width,
          height: inspection.height ?? item.height,
          metadata: inspection.metadata,
        };
      } catch {
        // ignore
      }
    }
    return {
      ...this.items[idx],
      favorite: this.favorites.has(id),
    };
  }

  getFilePath(id: string): string | undefined {
    return this.filePaths.get(id);
  }

  toggleFavorite(id: string): boolean {
    if (this.favorites.has(id)) {
      this.favorites.delete(id);
    } else {
      this.favorites.add(id);
    }
    writeJsonState(GALLERY_FAVORITES_FILE, Array.from(this.favorites));
    return this.favorites.has(id);
  }

  setFavorite(id: string, value: boolean): boolean {
    if (value) {
      this.favorites.add(id);
    } else {
      this.favorites.delete(id);
    }
    writeJsonState(GALLERY_FAVORITES_FILE, Array.from(this.favorites));
    return this.favorites.has(id);
  }

  batchSetFavorite(ids: string[], value: boolean): number {
    let changed = 0;
    for (const id of ids) {
      if (value) {
        if (!this.favorites.has(id)) {
          this.favorites.add(id);
          changed++;
        }
      } else if (this.favorites.delete(id)) {
        changed++;
      }
    }
    writeJsonState(GALLERY_FAVORITES_FILE, Array.from(this.favorites));
    return changed;
  }

  deleteItem(id: string): boolean {
    const filePath = this.filePaths.get(id);
    if (!filePath) return false;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      this.filePaths.delete(id);
      this.favorites.delete(id);
      this.items = this.items.filter((i) => i.id !== id);
      return true;
    } catch {
      return false;
    }
  }

  batchDelete(ids: string[]): number {
    let deleted = 0;
    let favChanged = false;
    for (const id of ids) {
      const filePath = this.filePaths.get(id);
      if (!filePath) continue;
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        this.filePaths.delete(id);
        if (this.favorites.delete(id)) favChanged = true;
        deleted++;
      } catch {
        // skip unreadable/locked files
      }
    }
    if (deleted > 0) {
      const deletedSet = new Set(ids);
      this.items = this.items.filter((i) => !deletedSet.has(i.id));
    }
    if (favChanged) {
      writeJsonState(GALLERY_FAVORITES_FILE, Array.from(this.favorites));
    }
    return deleted;
  }

  count(): number {
    return this.items.length;
  }
}

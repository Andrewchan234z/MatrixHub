import fs from 'node:fs';
import path from 'node:path';

const IGNORED_SUFFIXES = ['.tmp', '.part', '.crdownload', '.download', '.partial'];
const MODEL_WATCH_EXTS = new Set([
  '.safetensors',
  '.ckpt',
  '.pt',
  '.pth',
  '.bin',
  '.gguf',
  '.onnx',
  '.json',
  '.info',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);
const IMAGE_WATCH_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export interface LibraryWatcherOptions {
  debounceMs?: number;
  onModelsChanged: () => void;
  onGalleryChanged: () => void;
}

function isTempFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return IGNORED_SUFFIXES.some((s) => lower.endsWith(s));
}

/**
 * Watches Stability Matrix's Models/ and Images/ folders using native recursive fs.watch
 * with debouncing so newly downloaded or copied checkpoints, LoRAs, previews, and outputs
 * appear automatically across all connected desktop and Android clients.
 */
export class LibraryWatcher {
  private watchers: fs.FSWatcher[] = [];
  private modelTimer: ReturnType<typeof setTimeout> | null = null;
  private galleryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly debounceMs: number;

  constructor(private readonly opts: LibraryWatcherOptions) {
    this.debounceMs = opts.debounceMs ?? 1200;
  }

  watch(dataDir: string): void {
    this.close();
    if (!dataDir) return;

    const modelsDir = path.join(dataDir, 'Models');
    if (fs.existsSync(modelsDir)) {
      this.attachWatcher(modelsDir, (fileName) => {
        if (!fileName || isTempFile(fileName)) return;
        const ext = path.extname(fileName).toLowerCase();
        if (!ext || !MODEL_WATCH_EXTS.has(ext)) return;
        this.scheduleModelsRefresh();
      });
    }

    const imagesDir = path.join(dataDir, 'Images');
    if (fs.existsSync(imagesDir)) {
      this.attachWatcher(imagesDir, (fileName) => {
        if (!fileName || isTempFile(fileName)) return;
        const ext = path.extname(fileName).toLowerCase();
        if (!ext || !IMAGE_WATCH_EXTS.has(ext)) return;
        this.scheduleGalleryRefresh();
      });
    }
  }

  private attachWatcher(targetDir: string, onFileEvent: (fileName: string) => void): void {
    try {
      const watcher = fs.watch(targetDir, { recursive: true }, (_eventType, fileName) => {
        onFileEvent(typeof fileName === 'string' ? fileName : '');
      });
      watcher.on('error', () => {
        // Ignore transient watch errors (e.g., folder deleted/remounted)
      });
      this.watchers.push(watcher);
    } catch {
      // Fallback safely if OS denies recursive watch on a path
    }
  }

  private scheduleModelsRefresh(): void {
    if (this.modelTimer) clearTimeout(this.modelTimer);
    this.modelTimer = setTimeout(() => {
      this.modelTimer = null;
      this.opts.onModelsChanged();
    }, this.debounceMs);
  }

  private scheduleGalleryRefresh(): void {
    if (this.galleryTimer) clearTimeout(this.galleryTimer);
    this.galleryTimer = setTimeout(() => {
      this.galleryTimer = null;
      this.opts.onGalleryChanged();
    }, this.debounceMs);
  }

  close(): void {
    if (this.modelTimer) {
      clearTimeout(this.modelTimer);
      this.modelTimer = null;
    }
    if (this.galleryTimer) {
      clearTimeout(this.galleryTimer);
      this.galleryTimer = null;
    }
    for (const w of this.watchers) {
      try {
        w.close();
      } catch {
        // Ignore close errors
      }
    }
    this.watchers = [];
  }
}

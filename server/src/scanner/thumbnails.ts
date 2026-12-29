import fs from 'node:fs';
import path from 'node:path';
import { STATE_DIR } from '../config.js';

const THUMBS_DIR = path.join(STATE_DIR, 'thumbs');

type SharpFn = (input: string) => {
  resize: (opts: { width: number; withoutEnlargement: boolean }) => {
    webp: (opts: { quality: number }) => {
      toFile: (outPath: string) => Promise<unknown>;
    };
  };
};

let sharpLoader: Promise<SharpFn | null> | null = null;

function loadSharp(): Promise<SharpFn | null> {
  if (!sharpLoader) {
    sharpLoader = import('sharp')
      .then((mod) => (mod.default || mod) as unknown as SharpFn)
      .catch(() => null);
  }
  return sharpLoader;
}

const inFlight = new Map<string, Promise<string | null>>();

/**
 * Generates and caches a lightweight ~25KB 420px WebP thumbnail for fast Android Wi-Fi scrolling.
 * Falls back cleanly to null (caller streams original image) if sharp is unavailable.
 */
export async function getOrCreateThumbnail(id: string, sourceFilePath: string): Promise<string | null> {
  try {
    fs.mkdirSync(THUMBS_DIR, { recursive: true });
    const thumbPath = path.join(THUMBS_DIR, `${id}.webp`);
    if (fs.existsSync(thumbPath)) {
      return thumbPath;
    }

    const existing = inFlight.get(id);
    if (existing) return existing;

    const job = (async () => {
      const sharp = await loadSharp();
      if (!sharp) return null;
      try {
        await sharp(sourceFilePath)
          .resize({ width: 420, withoutEnlargement: true })
          .webp({ quality: 78 })
          .toFile(thumbPath);
        return thumbPath;
      } catch {
        return null;
      } finally {
        inFlight.delete(id);
      }
    })();

    inFlight.set(id, job);
    return await job;
  } catch {
    return null;
  }
}

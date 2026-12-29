import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { BackendHealth, BackendType, GeneratedImage, StudioParams } from '@matrixhub/shared';
import { GENERATED_DIR, ensureStateDirs } from '../config.js';
import { inspectPngBuffer } from '../scanner/pngMetadata.js';

export interface GenerateCallbacks {
  onProgress: (update: {
    progress: number;
    currentStep?: number;
    totalSteps?: number;
    statusMessage?: string;
    previewDataUrl?: string;
  }) => void;
}

export interface InferenceBackend {
  readonly type: BackendType;
  checkHealth(): Promise<BackendHealth>;
  generate(
    params: StudioParams,
    callbacks: GenerateCallbacks,
    signal: AbortSignal,
    customGraph?: Record<string, unknown>
  ): Promise<GeneratedImage[]>;
  interrupt(): Promise<void>;
}

export function resolveSeed(seed: number): number {
  if (Number.isFinite(seed) && seed >= 0) {
    return Math.floor(seed);
  }
  return crypto.randomInt(1, 2147483647);
}

export function registerExistingImageFile(
  fullPath: string,
  seed?: number
): GeneratedImage {
  let realPath = path.resolve(fullPath);
  try {
    realPath = fs.realpathSync(fullPath);
  } catch {
    // keep resolved path
  }
  const buffer = fs.readFileSync(realPath);
  const inspection = inspectPngBuffer(buffer);
  const id = crypto.createHash('sha1').update(realPath).digest('hex').slice(0, 14);

  return {
    id,
    url: `/media/gallery/${id}`,
    thumbnailUrl: `/media/gallery-thumb/${id}`,
    fileName: path.basename(realPath),
    width: inspection.width,
    height: inspection.height,
    seed: inspection.metadata?.seed ?? seed,
    metadata: inspection.metadata,
  };
}

export function saveGeneratedImageBuffer(
  buffer: Buffer,
  prefix = 'matrixhub',
  seed?: number
): GeneratedImage {
  ensureStateDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const shortId = crypto.randomBytes(4).toString('hex');
  const fileName = `${prefix}_${stamp}_${shortId}.png`;
  const fullPath = path.join(GENERATED_DIR, fileName);
  fs.writeFileSync(fullPath, buffer);

  const inspection = inspectPngBuffer(buffer);
  let realPath = path.resolve(fullPath);
  try {
    realPath = fs.realpathSync(fullPath);
  } catch {
    // ignore
  }
  const id = crypto.createHash('sha1').update(realPath).digest('hex').slice(0, 14);

  return {
    id,
    url: `/media/gallery/${id}`,
    thumbnailUrl: `/media/gallery-thumb/${id}`,
    fileName,
    width: inspection.width,
    height: inspection.height,
    seed: inspection.metadata?.seed ?? seed,
    metadata: inspection.metadata,
  };
}

export function decodeDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return {
      buffer: Buffer.from(dataUrl, 'base64'),
      mimeType: 'image/png',
      ext: 'png',
    };
  }
  const mimeType = match[1];
  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
    ? 'jpg'
    : mimeType.includes('webp')
      ? 'webp'
      : 'png';
  return {
    buffer: Buffer.from(match[2], 'base64'),
    mimeType,
    ext,
  };
}

import zlib from 'node:zlib';
import type { BackendHealth, GeneratedImage, StudioParams } from '@matrixhub/shared';
import {
  resolveSeed,
  saveGeneratedImageBuffer,
  type GenerateCallbacks,
  type InferenceBackend,
} from './adapter.js';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Pure Node.js PNG generator with embedded A1111 `parameters` tEXt chunk so Demo Mode
 * produces real inspectable & remixable PNG outputs without requiring native image binaries.
 */
export function createProceduralPng(
  width: number,
  height: number,
  seed: number,
  a1111Parameters: string,
  blurFactor = 0
): Buffer {
  const w = Math.min(512, Math.max(128, Math.round(width / 2)));
  const h = Math.min(640, Math.max(128, Math.round(height / 2)));

  // Deterministic palette derived from seed
  const hueShift = (seed % 360) / 360;
  const rA = Math.round(220 + 30 * Math.sin(hueShift * Math.PI * 2));
  const gA = Math.round(70 + 60 * Math.cos(hueShift * Math.PI * 2));
  const bA = Math.round(110 + 90 * Math.sin(hueShift * Math.PI * 2 + 1.4));

  const rB = Math.round(32 + 45 * Math.cos(hueShift * Math.PI * 2 + 2.2));
  const gB = Math.round(160 + 70 * Math.sin(hueShift * Math.PI * 2 + 0.7));
  const bB = Math.round(190 + 55 * Math.cos(hueShift * Math.PI * 2 + 0.5));

  const raw = Buffer.alloc((w * 3 + 1) * h);
  const cx1 = w * (0.28 + ((seed % 37) / 100));
  const cy1 = h * (0.28 + (((seed >> 4) % 37) / 100));
  const cx2 = w * (0.68 - ((seed % 23) / 100));
  const cy2 = h * (0.66 - (((seed >> 6) % 29) / 100));

  for (let y = 0; y < h; y++) {
    const rowStart = y * (w * 3 + 1);
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < w; x++) {
      const dx1 = (x - cx1) / w;
      const dy1 = (y - cy1) / h;
      const d1 = Math.exp(-(dx1 * dx1 + dy1 * dy1) * 6.5);

      const dx2 = (x - cx2) / w;
      const dy2 = (y - cy2) / h;
      const d2 = Math.exp(-(dx2 * dx2 + dy2 * dy2) * 5.2);

      const wave =
        0.5 +
        0.5 *
          Math.sin(
            (x / w) * Math.PI * (3 + (seed % 4)) +
              (y / h) * Math.PI * 2.5 +
              (seed % 19) * 0.3
          );
      const grid = (x % 32 === 0 || y % 32 === 0) && blurFactor === 0 ? 14 : 0;
      const noise = blurFactor > 0 ? (((x * 73856093) ^ (y * 19349663) ^ seed) & 63) * blurFactor : 0;

      const r = Math.min(255, Math.max(14, Math.round(18 + rA * d1 + rB * d2 * 0.4 + wave * 34 + grid + noise)));
      const g = Math.min(255, Math.max(15, Math.round(19 + gA * d1 + gB * d2 * 0.6 + wave * 20 + grid + noise)));
      const b = Math.min(255, Math.max(20, Math.round(25 + bA * d1 + bB * d2 * 0.85 + wave * 42 + grid + noise)));

      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 6 });
  const textPayload = Buffer.concat([
    Buffer.from('parameters', 'latin1'),
    Buffer.from([0]),
    Buffer.from(a1111Parameters, 'utf8'),
  ]);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('tEXt', textPayload),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function formatA1111Parameters(params: StudioParams, seed: number): string {
  const loraTags = params.loras
    .filter((l) => l.enabled !== false)
    .map((l) => `<lora:${l.displayName || l.name}:${l.weight}>`)
    .join(' ');
  const pos = [params.prompt.trim(), loraTags].filter(Boolean).join(', ');
  const lines = [
    pos || 'matrixhub demo render',
    `Negative prompt: ${params.negativePrompt || ''}`,
    `Steps: ${params.steps}, Sampler: ${params.sampler}, Schedule type: ${params.scheduler}, CFG scale: ${params.cfgScale}, Seed: ${seed}, Size: ${params.width}x${params.height}, Model: ${params.checkpoint || 'WAI-Illustrious-SDXL v14'}, Clip skip: ${params.clipSkip}`,
  ];
  return lines.join('\n');
}

export class MockAdapter implements InferenceBackend {
  readonly type = 'mock' as const;

  async checkHealth(): Promise<BackendHealth> {
    return {
      type: 'mock',
      name: 'Demo / Sandbox Engine',
      url: 'local://demo',
      online: true,
      latencyMs: 1,
      activeModel: 'WAI-Illustrious-SDXL v14',
      samplers: [
        'euler_ancestral',
        'euler',
        'dpmpp_2m',
        'dpmpp_2m_sde',
        'dpmpp_3m_sde',
        'ddim',
        'uni_pc',
        'lcm',
      ],
      schedulers: ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple', 'beta'],
      upscalers: ['4x-UltraSharp', 'Latent', 'R-ESRGAN 4x+ Anime6B', 'SwinIR_4x'],
    };
  }

  async generate(
    params: StudioParams,
    callbacks: GenerateCallbacks,
    signal: AbortSignal
  ): Promise<GeneratedImage[]> {
    const baseSeed = resolveSeed(params.seed);
    const totalSteps = Math.max(4, Math.min(12, Math.round(params.steps / 2)));

    for (let step = 1; step <= totalSteps; step++) {
      if (signal.aborted) {
        throw new Error('Generation cancelled');
      }
      await new Promise((r) => setTimeout(r, 170));
      const progress = step / (totalSteps + 1);
      const previewBuf = createProceduralPng(
        256,
        320,
        baseSeed,
        '',
        Math.max(0, 1 - step / totalSteps)
      );
      callbacks.onProgress({
        progress,
        currentStep: Math.round((step / totalSteps) * params.steps),
        totalSteps: params.steps,
        statusMessage: `Demo sampling step ${Math.round((step / totalSteps) * params.steps)}/${params.steps}`,
        previewDataUrl: `data:image/png;base64,${previewBuf.toString('base64')}`,
      });
    }

    const batch = Math.max(1, Math.min(4, params.batchSize || 1));
    const results: GeneratedImage[] = [];
    for (let i = 0; i < batch; i++) {
      const imgSeed = baseSeed + i;
      const meta = formatA1111Parameters(params, imgSeed);
      const png = createProceduralPng(params.width, params.height, imgSeed, meta, 0);
      results.push(saveGeneratedImageBuffer(png, 'demo', imgSeed));
    }

    callbacks.onProgress({ progress: 1, statusMessage: 'Completed (Demo Mode)' });
    return results;
  }

  async interrupt(): Promise<void> {
    // AbortSignal handles cancellation cleanly
  }
}

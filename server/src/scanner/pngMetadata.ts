import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseA1111Parameters, type ParsedGenerationMetadata } from '@matrixhub/shared';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export interface PngInspection {
  width?: number;
  height?: number;
  metadata?: ParsedGenerationMetadata;
}

export function inspectPngFile(filePath: string): PngInspection {
  try {
    const buf = fs.readFileSync(filePath);
    return inspectPngBuffer(buf);
  } catch {
    return {};
  }
}

export function inspectPngBuffer(buf: Buffer): PngInspection {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return {};
  }

  let width: number | undefined;
  let height: number | undefined;
  const textChunks: Record<string, string> = {};

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buf.length) break;

    const data = buf.subarray(dataStart, dataEnd);

    if (type === 'IHDR' && data.length >= 8) {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'tEXt') {
      const nulIdx = data.indexOf(0);
      if (nulIdx > 0) {
        const key = data.subarray(0, nulIdx).toString('latin1');
        const val = data.subarray(nulIdx + 1).toString('utf8');
        textChunks[key] = val;
      }
    } else if (type === 'zTXt') {
      const nulIdx = data.indexOf(0);
      if (nulIdx > 0 && nulIdx + 2 <= data.length) {
        const key = data.subarray(0, nulIdx).toString('latin1');
        const compressed = data.subarray(nulIdx + 2);
        try {
          textChunks[key] = zlib.inflateSync(compressed).toString('utf8');
        } catch {
          // Ignore malformed compressed chunk
        }
      }
    } else if (type === 'iTXt') {
      const nulIdx = data.indexOf(0);
      if (nulIdx > 0 && nulIdx + 3 < data.length) {
        const key = data.subarray(0, nulIdx).toString('latin1');
        const compressionFlag = data[nulIdx + 1];
        let cursor = nulIdx + 3; // skip compression flag + method
        const langEnd = data.indexOf(0, cursor);
        if (langEnd >= 0) {
          cursor = langEnd + 1;
          const transEnd = data.indexOf(0, cursor);
          if (transEnd >= 0) {
            cursor = transEnd + 1;
            const payload = data.subarray(cursor);
            try {
              textChunks[key] =
                compressionFlag === 1
                  ? zlib.inflateSync(payload).toString('utf8')
                  : payload.toString('utf8');
            } catch {
              // Ignore malformed iTXt
            }
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  let metadata: ParsedGenerationMetadata | undefined;
  if (textChunks.parameters) {
    metadata = parseA1111Parameters(textChunks.parameters);
  } else if (textChunks.prompt) {
    metadata = parseComfyUiPromptChunk(textChunks.prompt);
  }

  if (metadata && !metadata.width && width) metadata.width = width;
  if (metadata && !metadata.height && height) metadata.height = height;

  return { width, height, metadata };
}

export function parseComfyUiPromptChunk(rawJson: string): ParsedGenerationMetadata {
  const result: ParsedGenerationMetadata = {
    source: 'comfyui',
    rawText: rawJson,
  };

  let graph: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;
  try {
    graph = JSON.parse(rawJson);
  } catch {
    return { source: 'unknown', rawText: rawJson };
  }

  const loras: Array<{ name: string; weight: number }> = [];
  const textNodes = new Map<string, string>();
  let positiveRef: string | undefined;
  let negativeRef: string | undefined;

  for (const [nodeId, node] of Object.entries(graph)) {
    if (!node || typeof node !== 'object') continue;
    const type = String(node.class_type || '');
    const inputs = node.inputs || {};

    if (
      type === 'CheckpointLoaderSimple' ||
      type === 'CheckpointLoader' ||
      type === 'UNETLoader'
    ) {
      const ckpt = inputs.ckpt_name ?? inputs.unet_name;
      if (typeof ckpt === 'string' && !result.checkpoint) {
        result.checkpoint = ckpt;
      }
    } else if (type === 'VAELoader') {
      if (typeof inputs.vae_name === 'string') result.vae = inputs.vae_name;
    } else if (type === 'LoraLoader' || type === 'LoraLoaderModelOnly') {
      if (typeof inputs.lora_name === 'string') {
        const w = typeof inputs.strength_model === 'number' ? inputs.strength_model : 1;
        loras.push({ name: inputs.lora_name, weight: w });
      }
    } else if (type === 'CLIPSetLastLayer') {
      if (typeof inputs.stop_at_clip_layer === 'number') {
        result.clipSkip = Math.abs(inputs.stop_at_clip_layer);
      }
    } else if (type === 'CLIPTextEncode' || type === 'CLIPTextEncodeSDXL') {
      const txt =
        typeof inputs.text === 'string'
          ? inputs.text
          : typeof inputs.text_g === 'string'
            ? inputs.text_g
            : '';
      textNodes.set(nodeId, txt);
    } else if (type === 'EmptyLatentImage' || type === 'EmptySD3LatentImage') {
      if (typeof inputs.width === 'number') result.width = inputs.width;
      if (typeof inputs.height === 'number') result.height = inputs.height;
    } else if (type === 'KSampler' || type === 'KSamplerAdvanced') {
      if (typeof inputs.steps === 'number' && result.steps === undefined) result.steps = inputs.steps;
      if (typeof inputs.cfg === 'number' && result.cfgScale === undefined) result.cfgScale = inputs.cfg;
      if (typeof inputs.sampler_name === 'string' && !result.sampler) result.sampler = inputs.sampler_name;
      if (typeof inputs.scheduler === 'string' && !result.scheduler) result.scheduler = inputs.scheduler;
      if (typeof inputs.seed === 'number' && result.seed === undefined) result.seed = inputs.seed;
      if (typeof inputs.noise_seed === 'number' && result.seed === undefined) result.seed = inputs.noise_seed;
      if (typeof inputs.denoise === 'number' && result.denoisingStrength === undefined) {
        result.denoisingStrength = inputs.denoise;
      }
      if (Array.isArray(inputs.positive) && typeof inputs.positive[0] === 'string' && !positiveRef) {
        positiveRef = inputs.positive[0];
      }
      if (Array.isArray(inputs.negative) && typeof inputs.negative[0] === 'string' && !negativeRef) {
        negativeRef = inputs.negative[0];
      }
    }
  }

  if (positiveRef && textNodes.has(positiveRef)) {
    result.prompt = textNodes.get(positiveRef);
  }
  if (negativeRef && textNodes.has(negativeRef)) {
    result.negativePrompt = textNodes.get(negativeRef);
  }
  if (!result.prompt && textNodes.size > 0) {
    const texts = Array.from(textNodes.values());
    result.prompt = texts[0];
    if (texts[1] && !result.negativePrompt) result.negativePrompt = texts[1];
  }
  if (loras.length > 0) {
    result.loras = loras;
  }

  return result;
}

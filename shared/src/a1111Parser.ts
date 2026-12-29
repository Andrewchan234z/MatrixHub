import type { ParsedGenerationMetadata } from './types.js';

/**
 * Parses Automatic1111 / Forge / Civitai generation parameter strings.
 * Example:
 * masterpiece, best quality, <lora:myStyle:0.8>
 * Negative prompt: lowres, bad anatomy
 * Steps: 28, Sampler: DPM++ 2M, Schedule type: Karras, CFG scale: 7, Seed: 123456, Size: 832x1216, Model: illustriousXL_v1, Clip skip: 2
 */
export function parseA1111Parameters(rawText: string): ParsedGenerationMetadata {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  const result: ParsedGenerationMetadata = {
    source: 'a1111',
    rawText: cleaned,
  };

  if (!cleaned) {
    return { source: 'unknown', rawText: '' };
  }

  // Locate the metadata key-value line (typically starts with "Steps: ")
  const lines = cleaned.split('\n');
  let paramsLineIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^Steps:\s*\d+/i.test(lines[i].trim())) {
      paramsLineIdx = i;
      break;
    }
  }

  let promptBlock = cleaned;
  let paramsLine = '';
  if (paramsLineIdx >= 0) {
    paramsLine = lines.slice(paramsLineIdx).join(', ');
    promptBlock = lines.slice(0, paramsLineIdx).join('\n');
  }

  // Split positive and negative prompts
  const negMatch = promptBlock.match(/(?:^|\n)Negative prompt:\s*([\s\S]*)$/i);
  if (negMatch) {
    result.prompt = promptBlock.slice(0, negMatch.index).trim();
    result.negativePrompt = negMatch[1].trim();
  } else {
    result.prompt = promptBlock.trim();
  }

  // Extract inline LoRAs <lora:name:weight> from positive prompt
  if (result.prompt) {
    const loraRegex = /<lora:([^:>]+):([-+]?\d*\.?\d+)(?::[^>]*)?>/gi;
    const loras: Array<{ name: string; weight: number }> = [];
    let match: RegExpExecArray | null;
    while ((match = loraRegex.exec(result.prompt)) !== null) {
      const weight = parseFloat(match[2]);
      loras.push({ name: match[1].trim(), weight: Number.isFinite(weight) ? weight : 1 });
    }
    if (loras.length > 0) {
      result.loras = loras;
    }
  }

  // Parse key: value pairs respecting quoted values
  if (paramsLine) {
    const kvPairs = splitKeyValues(paramsLine);
    for (const [rawKey, rawVal] of kvPairs) {
      const key = rawKey.toLowerCase();
      const val = rawVal.trim().replace(/^"|"$/g, '');
      switch (key) {
        case 'steps':
          result.steps = parseInt(val, 10);
          break;
        case 'sampler':
          result.sampler = val;
          break;
        case 'schedule type':
        case 'scheduler':
          result.scheduler = val;
          break;
        case 'cfg scale':
        case 'distilled cfg scale':
          result.cfgScale = parseFloat(val);
          break;
        case 'seed':
          result.seed = parseInt(val, 10);
          break;
        case 'size': {
          const sizeMatch = val.match(/^(\d+)\s*x\s*(\d+)$/i);
          if (sizeMatch) {
            result.width = parseInt(sizeMatch[1], 10);
            result.height = parseInt(sizeMatch[2], 10);
          }
          break;
        }
        case 'model':
          result.checkpoint = val;
          break;
        case 'vae':
          result.vae = val;
          break;
        case 'clip skip':
          result.clipSkip = parseInt(val, 10);
          break;
        case 'denoising strength':
          result.denoisingStrength = parseFloat(val);
          break;
        case 'hires upscaler':
          result.hiresUpscaler = val;
          break;
        case 'hires upscale':
          result.hiresScale = parseFloat(val);
          break;
        case 'hires steps':
          result.hiresSteps = parseInt(val, 10);
          break;
      }
    }
  }

  return result;
}

function splitKeyValues(line: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  let current = '';
  let inQuotes = false;
  let braceDepth = 0;

  const pushSegment = (segment: string) => {
    const colonIdx = segment.indexOf(':');
    if (colonIdx > 0) {
      const k = segment.slice(0, colonIdx).trim();
      const v = segment.slice(colonIdx + 1).trim();
      if (k) pairs.push([k, v]);
    }
  };

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (!inQuotes && (ch === '{' || ch === '[')) {
      braceDepth++;
      current += ch;
    } else if (!inQuotes && (ch === '}' || ch === ']')) {
      braceDepth = Math.max(0, braceDepth - 1);
      current += ch;
    } else if (ch === ',' && !inQuotes && braceDepth === 0) {
      pushSegment(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) {
    pushSegment(current);
  }
  return pairs;
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STUDIO_PARAMS, parseA1111Parameters } from '@matrixhub/shared';
import { inspectPngBuffer, parseComfyUiPromptChunk } from '../src/scanner/pngMetadata.js';
import { createProceduralPng } from '../src/backends/mock.js';
import { buildComfyUiGraph, extractWorkflowFields } from '../src/backends/comfyui.js';
import { scanStabilityMatrixModels } from '../src/scanner/models.js';
import { LibraryWatcher } from '../src/scanner/watcher.js';
import { TagIndex } from '../src/scanner/tags.js';
import { createServer } from '../src/app.js';

describe('A1111 / Forge / Civitai parameter parser', () => {
  it('extracts prompts, LoRAs, sampler, steps, CFG, size, seed, and hires settings', () => {
    const sample = `masterpiece, best quality, cyberpunk skyline <lora:neon_rain:0.85> <lora:detail_xl:0.5>
Negative prompt: lowres, bad anatomy, watermark
Steps: 28, Sampler: DPM++ 2M, Schedule type: Karras, CFG scale: 6.5, Seed: 424242, Size: 832x1216, Model: illustriousXL_v14, Clip skip: 2, Denoising strength: 0.45, Hires upscale: 1.5, Hires steps: 14, Hires upscaler: 4x-UltraSharp`;

    const parsed = parseA1111Parameters(sample);
    expect(parsed.source).toBe('a1111');
    expect(parsed.prompt).toContain('cyberpunk skyline');
    expect(parsed.negativePrompt).toBe('lowres, bad anatomy, watermark');
    expect(parsed.steps).toBe(28);
    expect(parsed.sampler).toBe('DPM++ 2M');
    expect(parsed.scheduler).toBe('Karras');
    expect(parsed.cfgScale).toBe(6.5);
    expect(parsed.seed).toBe(424242);
    expect(parsed.width).toBe(832);
    expect(parsed.height).toBe(1216);
    expect(parsed.checkpoint).toBe('illustriousXL_v14');
    expect(parsed.clipSkip).toBe(2);
    expect(parsed.hiresScale).toBe(1.5);
    expect(parsed.hiresSteps).toBe(14);
    expect(parsed.hiresUpscaler).toBe('4x-UltraSharp');
    expect(parsed.loras).toEqual([
      { name: 'neon_rain', weight: 0.85 },
      { name: 'detail_xl', weight: 0.5 },
    ]);
  });
});

describe('PNG metadata inspection (A1111 & ComfyUI)', () => {
  it('round-trips embedded A1111 parameters inside a generated PNG buffer', () => {
    const paramsStr =
      'neon portrait\nNegative prompt: blurry\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 999, Size: 768x1152, Model: testXL';
    const png = createProceduralPng(768, 1152, 999, paramsStr);
    const inspected = inspectPngBuffer(png);
    expect(inspected.width).toBeGreaterThan(0);
    expect(inspected.height).toBeGreaterThan(0);
    expect(inspected.metadata?.prompt).toBe('neon portrait');
    expect(inspected.metadata?.negativePrompt).toBe('blurry');
    expect(inspected.metadata?.seed).toBe(999);
    expect(inspected.metadata?.checkpoint).toBe('testXL');
  });

  it('parses ComfyUI prompt JSON graph metadata cleanly', () => {
    const comfyGraph = {
      '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'flux1-dev.safetensors' } },
      '2': {
        class_type: 'LoraLoader',
        inputs: { lora_name: 'ink_style.safetensors', strength_model: 0.75 },
      },
      '3': { class_type: 'CLIPTextEncode', inputs: { text: 'ethereal crystal city' } },
      '4': { class_type: 'CLIPTextEncode', inputs: { text: 'bad quality' } },
      '5': { class_type: 'EmptyLatentImage', inputs: { width: 1024, height: 1024 } },
      '6': {
        class_type: 'KSampler',
        inputs: {
          positive: ['3', 0],
          negative: ['4', 0],
          steps: 22,
          cfg: 3.5,
          seed: 777,
          sampler_name: 'euler',
          scheduler: 'simple',
        },
      },
    };
    const meta = parseComfyUiPromptChunk(JSON.stringify(comfyGraph));
    expect(meta.source).toBe('comfyui');
    expect(meta.checkpoint).toBe('flux1-dev.safetensors');
    expect(meta.prompt).toBe('ethereal crystal city');
    expect(meta.negativePrompt).toBe('bad quality');
    expect(meta.steps).toBe(22);
    expect(meta.cfgScale).toBe(3.5);
    expect(meta.seed).toBe(777);
    expect(meta.loras).toEqual([{ name: 'ink_style.safetensors', weight: 0.75 }]);
  });
});

describe('ComfyUI dynamic graph builder & workflow field extractor', () => {
  it('builds Txt2Img graph with stacked LoRAs, Clip Skip, and Hires.fix', () => {
    const { graph, seed } = buildComfyUiGraph({
      ...DEFAULT_STUDIO_PARAMS,
      checkpoint: 'SDXL/juggernaut.safetensors',
      prompt: 'studio portrait',
      negativePrompt: 'lowres',
      seed: 12345,
      clipSkip: 2,
      loras: [
        {
          id: 'l1',
          name: 'style_a.safetensors',
          displayName: 'Style A',
          relativePath: 'Styles/style_a.safetensors',
          weight: 0.75,
          triggerWords: [],
        },
      ],
      hiresFix: {
        enabled: true,
        upscaler: 'Latent',
        scale: 1.5,
        steps: 12,
        denoisingStrength: 0.4,
      },
    });

    expect(seed).toBe(12345);
    const nodes = Object.values(graph) as Array<{ class_type: string }>;
    const types = nodes.map((n) => n.class_type);
    expect(types).toContain('CheckpointLoaderSimple');
    expect(types).toContain('CLIPSetLastLayer');
    expect(types).toContain('LoraLoader');
    expect(types).toContain('LatentUpscale');
    expect(types.filter((t) => t === 'KSampler')).toHaveLength(2);
    expect(types).toContain('SaveImage');

    const fields = extractWorkflowFields(graph);
    expect(fields.some((f) => f.fieldType === 'textarea')).toBe(true);
    expect(fields.some((f) => f.fieldType === 'checkpoint')).toBe(true);
    expect(fields.some((f) => f.fieldType === 'seed')).toBe(true);
  });

  it('builds Img2Img graph with LoadImage and VAEEncode', () => {
    const { graph } = buildComfyUiGraph(
      {
        ...DEFAULT_STUDIO_PARAMS,
        mode: 'img2img',
        denoisingStrength: 0.6,
      },
      { initImage: 'uploaded_001.png' }
    );
    const types = (Object.values(graph) as Array<{ class_type: string }>).map((n) => n.class_type);
    expect(types).toContain('LoadImage');
    expect(types).toContain('VAEEncode');
    expect(types).not.toContain('EmptyLatentImage');
  });

  it('builds UNETLoader + CLIPLoader + VAELoader graph for Diffusion Models (Anima)', () => {
    const { graph } = buildComfyUiGraph({
      ...DEFAULT_STUDIO_PARAMS,
      loaderType: 'unet',
      checkpoint: 'anima_baseV10.safetensors',
      textEncoder: 'qwen_3_06b_base.safetensors',
      clipType: 'qwen_image',
      vae: 'qwen_image_vae.safetensors',
    });
    const types = (Object.values(graph) as Array<{ class_type: string }>).map((n) => n.class_type);
    expect(types).toContain('UNETLoader');
    expect(types).toContain('CLIPLoader');
    expect(types).toContain('VAELoader');
    expect(types).not.toContain('CheckpointLoaderSimple');
  });
});

describe('Danbooru / e621 TagIndex autocomplete', () => {
  it('loads CSV tags and returns prefix & alias matches sorted by popularity', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'matrixhub-tags-test-'));
    try {
      const tagsDir = path.join(tmpRoot, 'Tags');
      fs.mkdirSync(tagsDir, { recursive: true });
      fs.writeFileSync(
        path.join(tagsDir, 'danbooru.csv'),
        [
          '1girl,0,4114588,"1girls,sole_female"',
          'long_hair,0,2898315,longhair',
          'looking_at_viewer,0,2017032,pov_eye_contact',
        ].join('\n')
      );
      const index = new TagIndex();
      expect(index.refresh(tmpRoot)).toBe(3);
      const hits = index.search('long');
      expect(hits[0].tag).toBe('long_hair');
      const aliasHits = index.search('sole_female');
      expect(aliasHits[0].tag).toBe('1girl');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('Stability Matrix Models scanner', () => {
  it('scans checkpoints, LoRAs, .cm-info.json metadata, and .preview.png files', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'matrixhub-sm-test-'));
    try {
      const ckptDir = path.join(tmpRoot, 'Models', 'StableDiffusion', 'Anime');
      const loraDir = path.join(tmpRoot, 'Models', 'Lora');
      fs.mkdirSync(ckptDir, { recursive: true });
      fs.mkdirSync(loraDir, { recursive: true });

      fs.writeFileSync(path.join(ckptDir, 'myIllustrious.safetensors'), 'dummy-weights');
      fs.writeFileSync(
        path.join(ckptDir, 'myIllustrious.cm-info.json'),
        JSON.stringify({
          ModelName: 'My Illustrious XL',
          BaseModel: 'Illustrious',
          Tags: ['anime', 'lineart'],
          TrainedWords: ['masterpiece', 'anime style'],
        })
      );
      fs.writeFileSync(path.join(ckptDir, 'myIllustrious.preview.png'), Buffer.from([137, 80, 78, 71]));
      fs.writeFileSync(path.join(loraDir, 'cyber_flux_lora.safetensors'), 'dummy-lora');

      const { models, previewPaths } = scanStabilityMatrixModels(tmpRoot);
      expect(models).toHaveLength(2);

      const ckpt = models.find((m) => m.category === 'checkpoint')!;
      expect(ckpt.displayName).toBe('My Illustrious XL');
      expect(ckpt.baseModel).toBe('Illustrious');
      expect(ckpt.tags).toEqual(['anime', 'lineart']);
      expect(ckpt.triggerWords).toEqual(['masterpiece', 'anime style']);
      expect(ckpt.previewUrl).toBe(`/media/model-preview/${ckpt.id}`);
      expect(previewPaths.has(ckpt.id)).toBe(true);

      const lora = models.find((m) => m.category === 'lora')!;
      expect(lora.baseModel).toBe('Flux.1');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('auto-detects newly added LoRA files via LibraryWatcher', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'matrixhub-watch-test-'));
    const loraDir = path.join(tmpRoot, 'Models', 'Lora');
    fs.mkdirSync(loraDir, { recursive: true });

    let modelChanges = 0;
    const watcher = new LibraryWatcher({
      debounceMs: 80,
      onModelsChanged: () => {
        modelChanges++;
      },
      onGalleryChanged: () => {},
    });

    try {
      watcher.watch(tmpRoot);
      // Temporary download file should be ignored
      fs.writeFileSync(path.join(loraDir, 'new_style.safetensors.part'), 'downloading');
      await new Promise((r) => setTimeout(r, 150));
      expect(modelChanges).toBe(0);

      // Final .safetensors file should trigger auto-detection
      fs.writeFileSync(path.join(loraDir, 'new_style.safetensors'), 'ready');
      await new Promise((r) => setTimeout(r, 250));
      expect(modelChanges).toBeGreaterThanOrEqual(1);

      const { models } = scanStabilityMatrixModels(tmpRoot);
      expect(models.some((m) => m.fileName === 'new_style.safetensors')).toBe(true);
    } finally {
      watcher.close();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('Fastify Server Bridge API smoke tests', () => {
  it('serves health, models, pairing flow, and mock job execution', async () => {
    const { app, auth } = await createServer();
    try {
      const healthRes = await app.inject({ method: 'GET', url: '/api/health' });
      expect(healthRes.statusCode).toBe(200);
      expect(healthRes.json().ok).toBe(true);

      const modelsRes = await app.inject({ method: 'GET', url: '/api/models' });
      expect(modelsRes.statusCode).toBe(200);
      expect(modelsRes.json().models.length).toBeGreaterThan(0);

      // Pair with current PIN
      const pin = auth.getPin();
      const pairRes = await app.inject({
        method: 'POST',
        url: '/api/auth/pair',
        payload: { pin, deviceName: 'Pixel 9 Pro' },
      });
      expect(pairRes.statusCode).toBe(200);
      const { token } = pairRes.json() as { token: string };
      expect(token.startsWith('mh_')).toBe(true);

      // Trigger a mock generation job
      const jobRes = await app.inject({
        method: 'POST',
        url: '/api/jobs',
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          ...DEFAULT_STUDIO_PARAMS,
          backend: 'mock',
          prompt: 'test neon wave',
          steps: 8,
        },
      });
      expect(jobRes.statusCode).toBe(200);
      expect(jobRes.json().job.backend).toBe('mock');

      // Missing JS assets must return 404 (never 200 text/html SPA fallback)
      const missingAsset = await app.inject({ method: 'GET', url: '/assets/nonexistent.js' });
      expect(missingAsset.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

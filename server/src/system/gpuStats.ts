import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GpuStats } from '@matrixhub/shared';

const execFileAsync = promisify(execFile);

export async function readGpuStats(comfyUrl?: string): Promise<GpuStats> {
  // 1. Try nvidia-smi directly on Windows/Linux
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      [
        '--query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu',
        '--format=csv,noheader,nounits',
      ],
      { timeout: 2000 }
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (firstLine) {
      const [name, used, total, util, temp] = firstLine.split(',').map((s) => s.trim());
      return {
        available: true,
        name: name || 'NVIDIA GPU',
        vramUsedMb: Number(used) || 0,
        vramTotalMb: Number(total) || 0,
        utilizationPercent: Number(util) || 0,
        temperatureC: Number(temp) || undefined,
        source: 'nvidia-smi',
      };
    }
  } catch {
    // Fall back to ComfyUI system_stats
  }

  // 2. Try ComfyUI /system_stats if online
  if (comfyUrl) {
    try {
      const res = await fetch(`${comfyUrl.replace(/\/+$/, '')}/system_stats`, {
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          devices?: Array<{
            name?: string;
            vram_total?: number;
            vram_free?: number;
          }>;
        };
        const dev = data.devices?.[0];
        if (dev && dev.vram_total) {
          const totalMb = Math.round(dev.vram_total / (1024 * 1024));
          const freeMb = Math.round((dev.vram_free || 0) / (1024 * 1024));
          return {
            available: true,
            name: dev.name || 'Local GPU',
            vramUsedMb: Math.max(0, totalMb - freeMb),
            vramTotalMb: totalMb,
            source: 'comfyui',
          };
        }
      }
    } catch {
      // Ignore
    }
  }

  return {
    available: false,
    name: 'Local GPU (Demo / Standby)',
    vramUsedMb: 0,
    vramTotalMb: 0,
    source: 'mock',
  };
}

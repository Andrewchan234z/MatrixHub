import fs from 'node:fs';
import path from 'node:path';
import type { TagSuggestion } from '@matrixhub/shared';

interface IndexedTag extends TagSuggestion {
  lower: string;
  spaced: string;
  aliasLower: string;
}

const FALLBACK_TAGS: TagSuggestion[] = [
  { tag: 'masterpiece', category: 5, count: 2500000 },
  { tag: 'best_quality', category: 5, count: 2400000 },
  { tag: 'amazing_quality', category: 5, count: 1800000 },
  { tag: 'highres', category: 5, count: 3008413 },
  { tag: 'absurdres', category: 5, count: 1950000 },
  { tag: '1girl', category: 0, count: 4114588 },
  { tag: 'solo', category: 0, count: 3426446 },
  { tag: 'long_hair', category: 0, count: 2898315 },
  { tag: 'looking_at_viewer', category: 0, count: 2017032 },
  { tag: 'cinematic_lighting', category: 0, count: 950000 },
  { tag: 'depth_of_field', category: 0, count: 880000 },
  { tag: 'volumetric_lighting', category: 0, count: 620000 },
  { tag: 'score_9', category: 5, count: 900000 },
  { tag: 'score_8_up', category: 5, count: 890000 },
  { tag: 'score_7_up', category: 5, count: 870000 },
  { tag: 'newest', category: 5, count: 780000 },
];

function parseCsvLine(line: string): [string, number, number, string] | null {
  if (!line) return null;
  const c1 = line.indexOf(',');
  if (c1 <= 0) return null;
  const c2 = line.indexOf(',', c1 + 1);
  if (c2 <= c1) return null;
  const c3 = line.indexOf(',', c2 + 1);

  const tag = line.slice(0, c1).trim();
  const category = parseInt(line.slice(c1 + 1, c2), 10);
  const count = parseInt(c3 > c2 ? line.slice(c2 + 1, c3) : line.slice(c2 + 1), 10);
  if (!tag || !Number.isFinite(count)) return null;

  let aliasRaw = c3 > c2 ? line.slice(c3 + 1).trim() : '';
  if (aliasRaw.startsWith('"') && aliasRaw.endsWith('"')) {
    aliasRaw = aliasRaw.slice(1, -1);
  }
  return [tag, Number.isFinite(category) ? category : 0, count, aliasRaw];
}

export class TagIndex {
  private tags: IndexedTag[] = [];
  private loadedSource = 'fallback';

  constructor() {
    this.loadFallback();
  }

  private loadFallback(): void {
    this.tags = FALLBACK_TAGS.map((t) => ({
      ...t,
      lower: t.tag.toLowerCase(),
      spaced: t.tag.toLowerCase().replace(/_/g, ' '),
      aliasLower: '',
    }));
    this.loadedSource = 'fallback';
  }

  refresh(dataDir: string): number {
    if (!dataDir) {
      this.loadFallback();
      return this.tags.length;
    }

    const tagsDir = path.join(dataDir, 'Tags');
    const candidates = [
      path.join(tagsDir, 'danbooru_e621_merged.csv'),
      path.join(tagsDir, 'danbooru.csv'),
      path.join(tagsDir, 'e621.csv'),
    ];

    const target = candidates.find((p) => fs.existsSync(p));
    if (!target) {
      this.loadFallback();
      return this.tags.length;
    }

    try {
      const content = fs.readFileSync(target, 'utf8');
      const lines = content.split(/\r?\n/);
      const parsed: IndexedTag[] = [];
      const seen = new Set<string>();

      // Cap at top 85,000 most popular tags for sub-2ms search & low memory footprint
      const MAX_TAGS = 85000;
      for (let i = 0; i < lines.length && parsed.length < MAX_TAGS; i++) {
        const entry = parseCsvLine(lines[i]);
        if (!entry) continue;
        const [tag, category, count, aliasRaw] = entry;
        const lower = tag.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);

        const aliases = aliasRaw
          ? aliasRaw
              .split(',')
              .map((a) => a.trim())
              .filter(Boolean)
              .slice(0, 5)
          : undefined;

        parsed.push({
          tag,
          category,
          count,
          aliases,
          lower,
          spaced: lower.replace(/_/g, ' '),
          aliasLower: aliasRaw.toLowerCase(),
        });
      }

      parsed.sort((a, b) => b.count - a.count);
      this.tags = parsed;
      this.loadedSource = path.basename(target);
      return this.tags.length;
    } catch {
      this.loadFallback();
      return this.tags.length;
    }
  }

  getInfo(): { count: number; source: string } {
    return { count: this.tags.length, source: this.loadedSource };
  }

  search(query: string, limit = 14): TagSuggestion[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const qUnderscore = q.replace(/\s+/g, '_');
    const qSpaced = q.replace(/_/g, ' ');

    const prefixMatches: TagSuggestion[] = [];
    const containsMatches: TagSuggestion[] = [];
    const aliasMatches: TagSuggestion[] = [];

    for (let i = 0; i < this.tags.length; i++) {
      const t = this.tags[i];
      if (t.lower.startsWith(qUnderscore) || t.spaced.startsWith(qSpaced)) {
        prefixMatches.push({ tag: t.tag, category: t.category, count: t.count, aliases: t.aliases });
        if (prefixMatches.length >= limit) break;
      } else if (
        containsMatches.length < limit &&
        (t.lower.includes(qUnderscore) || t.spaced.includes(qSpaced))
      ) {
        containsMatches.push({ tag: t.tag, category: t.category, count: t.count, aliases: t.aliases });
      } else if (
        aliasMatches.length < limit &&
        t.aliasLower &&
        (t.aliasLower.includes(qUnderscore) || t.aliasLower.includes(qSpaced))
      ) {
        aliasMatches.push({ tag: t.tag, category: t.category, count: t.count, aliases: t.aliases });
      }
    }

    return [...prefixMatches, ...containsMatches, ...aliasMatches].slice(0, limit);
  }
}

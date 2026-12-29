import React, { useEffect, useState } from 'react';
import type { TagSuggestion } from '@matrixhub/shared';
import { api } from '../../api/client';

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

function categoryColor(cat: number): string {
  switch (cat) {
    case 1:
      return 'border-rose-500/35 bg-rose-500/10 text-rose-200'; // Artist
    case 3:
      return 'border-violet-500/35 bg-violet-500/10 text-violet-200'; // Copyright
    case 4:
      return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'; // Character
    case 5:
      return 'border-amber-500/35 bg-amber-500/10 text-amber-200'; // Meta
    default:
      return 'border-sky-500/25 bg-sky-500/10 text-sky-100'; // General
  }
}

export function extractCurrentToken(prompt: string): { prefix: string; token: string } {
  const lastComma = Math.max(prompt.lastIndexOf(','), prompt.lastIndexOf('\n'));
  const prefix = lastComma >= 0 ? prompt.slice(0, lastComma + 1) : '';
  const rawToken = lastComma >= 0 ? prompt.slice(lastComma + 1) : prompt;
  const cleaned = rawToken.trim().replace(/^[(\s]+/, '');
  return { prefix, token: cleaned };
}

export function adjustLastTagWeight(prompt: string, delta: number): string {
  const trimmed = prompt.trimEnd();
  if (!trimmed) return prompt;
  const trailingComma = trimmed.endsWith(',');
  const base = trailingComma ? trimmed.slice(0, -1).trimEnd() : trimmed;
  const lastComma = base.lastIndexOf(',');
  const before = lastComma >= 0 ? `${base.slice(0, lastComma + 1)} ` : '';
  const lastPart = (lastComma >= 0 ? base.slice(lastComma + 1) : base).trim();
  if (!lastPart) return prompt;

  const weighted = lastPart.match(/^\((.+):([-+]?\d*\.?\d+)\)$/);
  let tagText = lastPart;
  let weight = 1.0;
  if (weighted) {
    tagText = weighted[1].trim();
    weight = parseFloat(weighted[2]) || 1.0;
  }

  const nextWeight = Math.max(0.2, Math.min(2.0, Math.round((weight + delta) * 10) / 10));
  const formatted = Math.abs(nextWeight - 1.0) < 0.01 ? tagText : `(${tagText}:${nextWeight.toFixed(1)})`;
  return `${before}${formatted}${trailingComma ? ', ' : ''}`;
}

interface PromptTagAutocompleteProps {
  value: string;
  onSelectTag: (nextPrompt: string) => void;
}

export const PromptTagAutocomplete: React.FC<PromptTagAutocompleteProps> = ({
  value,
  onSelectTag,
}) => {
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([]);
  const { prefix, token } = extractCurrentToken(value);

  useEffect(() => {
    if (!token || token.length < 2 || token.includes(':') || token.startsWith('<')) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      void api
        .searchTags(token, 12)
        .then((res) => {
          if (!cancelled) setSuggestions(res.tags);
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 110);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token]);

  if (suggestions.length === 0) return null;

  return (
    <div className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto pb-1">
      {suggestions.map((item) => {
        const displayTag = item.tag.replace(/_/g, ' ');
        return (
          <button
            key={item.tag}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const spacer = prefix && !prefix.endsWith(' ') && !prefix.endsWith('\n') ? ' ' : '';
              onSelectTag(`${prefix}${spacer}${displayTag}, `);
              setSuggestions([]);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition active:scale-95 ${categoryColor(
              item.category
            )}`}
          >
            <span>{displayTag}</span>
            <span className="font-mono text-[9px] opacity-65 tabular-nums">
              {formatCount(item.count)}
            </span>
          </button>
        );
      })}
    </div>
  );
};

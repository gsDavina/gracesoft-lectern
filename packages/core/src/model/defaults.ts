import type { Features, Meta } from './types.js';

export const DEFAULT_META: Omit<Meta, 'title'> = {
  theme: 'light',
  aspect: '16:9',
  lang: 'en',
  transition: 'slide',
};

export function defaultFeatures(): Features {
  return {
    progress: { enabled: true, hideOnFirst: false },
    verticalIndicator: { enabled: true },
    counter: { enabled: true, format: 'h/total' },
    timing: { enabled: false, wordsPerMinute: 130, secondsPerSlide: 20 },
    sectionLabel: { enabled: true },
    print: { backgrounds: true, pageNumbers: true, notes: 'none' },
  };
}

export const CANVAS: Record<Meta['aspect'], { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1440, height: 1080 },
  '16:10': { width: 1728, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type FeaturesInput = DeepPartial<Features>;

/** Merge feature layers (project config → deck) over the defaults. Later layers win. */
export function mergeFeatures(...layers: Array<FeaturesInput | undefined>): Features {
  const out = defaultFeatures() as unknown as Record<string, Record<string, unknown>>;
  for (const layer of layers) {
    if (!layer) continue;
    for (const [k, v] of Object.entries(layer)) {
      if (v === undefined || !(k in out)) continue;
      out[k] = { ...out[k], ...(v as Record<string, unknown>) };
    }
  }
  return out as unknown as Features;
}

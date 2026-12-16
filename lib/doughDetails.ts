/**
 * Optional dough details: the formula numbers a baker may know about their
 * dough. All are baker's percentages, relative to total flour weight. Every
 * field has a typical default, so a baker who never opens the section gets
 * sensible behaviour.
 *
 * These feed the fermentation scene's character (how open the crumb is, how
 * strong the network, how many microbes). They do not change the planned
 * bulk time: the timer's suggestion still comes from temperature and the
 * baker's own history (lib/bulkCoach.ts).
 */
import type { BakerInputs } from '@/model/doughState';

export interface DoughDetails {
  /** Water ÷ flour, e.g. 0.75 = 75%. */
  hydration: number;
  /** Levain/starter ÷ flour, e.g. 0.20 = 20%. */
  inoculation: number;
  /** Flour protein %, as printed on the bag, e.g. 12.7. */
  proteinPct: number;
  /** Whole-grain share of the flour, 0–1. */
  wholeGrain: number;
  /** Salt ÷ flour, e.g. 0.02 = 2%. */
  salt: number;
}

/**
 * Typical sourdough numbers. 12.7% protein is the figure widely reported for
 * King Arthur bread flour (King Arthur publishes 11.7% for its all-purpose).
 */
export const TYPICAL_DOUGH: DoughDetails = {
  hydration: 0.75,
  inoculation: 0.2,
  proteinPct: 12.7,
  wholeGrain: 0,
  salt: 0.02,
};

export const FLOUR_PRESETS: { label: string; proteinPct: number }[] = [
  { label: 'All-purpose', proteinPct: 11.7 },
  { label: 'Bread', proteinPct: 12.7 },
  { label: 'High-gluten', proteinPct: 14.0 },
];

/** Slider ranges, in whole display units (percent, or tenths for protein/salt). */
export const DOUGH_RANGES = {
  hydration: { min: 55, max: 100, step: 1 },
  inoculation: { min: 5, max: 50, step: 1 },
  protein: { min: 90, max: 150, step: 1 }, // tenths of a percent: 90 = 9.0%
  wholeGrain: { min: 0, max: 100, step: 5 },
  salt: { min: 10, max: 30, step: 1 }, // tenths of a percent: 20 = 2.0%
};

/**
 * Map flour protein to the dough model's 0–1 "flour strength". 9% (cake/pastry
 * territory) reads as weak, ~13.4%+ as very strong; bread flour lands at ~0.84,
 * next to the model's 0.85 default. (Art choice; TODO verify against references.)
 */
export function flourStrengthFromProtein(proteinPct: number): number {
  return Math.max(0, Math.min(1, (proteinPct - 9) / 4.4));
}

/**
 * The dough model's inputs for these details. Temperature is passed through
 * as given; callers that drive progress as elapsed ÷ plan should keep the
 * model's baseline temperature, because the plan already accounts for it.
 */
export function toBakerInputs(d: DoughDetails, tempF: number): BakerInputs {
  return {
    tempF,
    inoculation: d.inoculation,
    hydration: d.hydration,
    flourStrength: flourStrengthFromProtein(d.proteinPct),
    wholeGrain: d.wholeGrain,
    salt: d.salt,
  };
}

export function isTypicalDough(d: DoughDetails): boolean {
  return (
    Math.round(d.hydration * 100) === Math.round(TYPICAL_DOUGH.hydration * 100) &&
    Math.round(d.inoculation * 100) === Math.round(TYPICAL_DOUGH.inoculation * 100) &&
    Math.round(d.proteinPct * 10) === Math.round(TYPICAL_DOUGH.proteinPct * 10) &&
    Math.round(d.wholeGrain * 100) === Math.round(TYPICAL_DOUGH.wholeGrain * 100) &&
    Math.round(d.salt * 1000) === Math.round(TYPICAL_DOUGH.salt * 1000)
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** One-line summary, e.g. "75% water · 20% starter · 12.7% protein · 2% salt". */
export function summarizeDough(d: DoughDetails): string {
  const parts = [
    `${pct(d.hydration)} water`,
    `${pct(d.inoculation)} starter`,
    `${d.proteinPct.toFixed(1)}% protein`,
  ];
  if (d.wholeGrain > 0) parts.push(`${pct(d.wholeGrain)} whole grain`);
  parts.push(`${(d.salt * 100).toFixed(1).replace(/\.0$/, '')}% salt`);
  return parts.join(' · ');
}

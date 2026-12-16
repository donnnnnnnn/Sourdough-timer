/**
 * Optional dough details: the formula numbers a baker may know about their
 * dough. All are baker's percentages, relative to total flour weight. Every
 * field has a typical default, so a baker who never opens the section gets
 * sensible behaviour.
 *
 * Starter amount, whole grain, salt and hydration change how fast the dough
 * ferments, so they shift the planned bulk time (suggestBulk in
 * lib/bulkCoach.ts, via adjustForDough below). Flour protein doesn't: it
 * changes how well the dough holds gas, not how fast gas is made. All of them
 * also feed the fermentation scene's character (how open the crumb is, how
 * strong the network, how many microbes).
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

// ── Timing: how the formula changes bulk length ─────────────────────────────
//
// Expressed at the timer's 78°F baseline. The caller (suggestBulk) then
// applies its temperature factor to the result.

/**
 * Share of a bulk that one population doubling takes. The sourdough
 * lactobacillus divides in a little under an hour at 28°C (82°F), with the
 * yeast slower (Gänzle, Ehmann & Hammes 1998, AEM 64:2616, and summaries of
 * it). We use ~90 min of a typical 4-hour bulk at 78°F, i.e. 0.375: an
 * estimate, TODO verify against references. It's a share rather than fixed
 * minutes because a culture that ferments faster (warmer, livelier starter)
 * also doubles faster.
 */
export const DOUBLING_SHARE = 0.375;

/**
 * Starter amount. Microbes grow exponentially, so doubling the starting
 * population saves one doubling time: 40% starter is one doubling ahead of
 * 20%, and 10% is one behind. Returns the multiplier on bulk time
 * (1 = typical; 0.625 at 40%; 1.375 at 10%), never below 0.35.
 */
export function starterFactor(inoculation: number): number {
  const i = Math.max(0.02, inoculation);
  return Math.max(0.35, 1 - DOUBLING_SHARE * Math.log2(i / TYPICAL_DOUGH.inoculation));
}

/**
 * Relative fermentation speed from everything except starter amount and
 * temperature (1 = typical dough; 1.2 = 20% faster).
 * - Whole grain: bran and germ bring minerals, micronutrients and buffering
 *   that speed microbial growth and acidification, and wholemeal doughs
 *   ferment in less time in baking tests. +25% speed at 100% whole grain is
 *   an estimate that matches the dough model's own whole-grain boost (TODO
 *   verify the magnitude against references).
 * - Salt: slows yeast gas production a little (about 9% at 1.5% salt), and
 *   more for the lactobacilli (growth stops entirely at 4%). 6% slower per 1%
 *   of salt, relative to 2%.
 * - Hydration: wetter dough ferments a little faster (easier diffusion; more
 *   acidification at higher dough yield). ±5% per 10 points of hydration,
 *   clamped (estimate).
 * - Flour protein: changes gas *retention*, not production, so it isn't here.
 */
export function speedFactor(d: DoughDetails): number {
  const wholeGrain = 1 + 0.25 * Math.max(0, Math.min(1, d.wholeGrain));
  const salt = (1 - 0.06 * d.salt * 100) / (1 - 0.06 * TYPICAL_DOUGH.salt * 100);
  const hydration = Math.max(0.9, Math.min(1.1, 1 + 0.5 * (d.hydration - TYPICAL_DOUGH.hydration)));
  return wholeGrain * Math.max(0.6, salt) * hydration;
}

/**
 * Bulk minutes at 78°F for this dough, from the minutes a typical dough would
 * need at 78°F.
 */
export function adjustForDough(typicalMinutes: number, d: DoughDetails): number {
  return (typicalMinutes * starterFactor(d.inoculation)) / speedFactor(d);
}

/** The inverse: what a logged bake would have taken with a typical dough. */
export function typicalEquivalent(minutes: number, d: DoughDetails): number {
  return (minutes * speedFactor(d)) / starterFactor(d.inoculation);
}

/** Short reasons for the suggestion, only for effects of 3% or more. */
export function doughReasons(d: DoughDetails): string[] {
  const out: string[] = [];
  const starter = starterFactor(d.inoculation);
  if (Math.abs(starter - 1) >= 0.03) {
    out.push(`${Math.round(d.inoculation * 100)}% starter ferments ${starter < 1 ? 'faster' : 'slower'}`);
  }
  if (d.wholeGrain >= 0.12) out.push(`${Math.round(d.wholeGrain * 100)}% whole grain ferments faster`);
  const saltPct = (d.salt * 100).toFixed(1).replace(/\.0$/, '');
  if (Math.abs(d.salt - TYPICAL_DOUGH.salt) >= 0.005) {
    out.push(`${saltPct}% salt ${d.salt > TYPICAL_DOUGH.salt ? 'slows it a little' : 'speeds it a little'}`);
  }
  if (Math.abs(d.hydration - TYPICAL_DOUGH.hydration) >= 0.06) {
    out.push(`${Math.round(d.hydration * 100)}% hydration ${d.hydration > TYPICAL_DOUGH.hydration ? 'moves a bit faster' : 'moves a bit slower'}`);
  }
  return out;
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

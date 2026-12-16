import type { BakeLog } from '@/store/useBakeStore';
import {
  TYPICAL_DOUGH,
  adjustForDough,
  doughReasons,
  typicalEquivalent,
  type DoughDetails,
} from '@/lib/doughDetails';

/**
 * Estimates dough rise % from how far through bulk fermentation we are.
 *
 * Because targetMinutes is already temperature-corrected by suggestBulk,
 * the fraction elapsed/target captures temperature implicitly — a hot kitchen
 * shortens the target the same way it shortens actual fermentation. Up to
 * the target, the curve is a sigmoid (slow lag phase → rapid CO2 production)
 * calibrated so elapsed == target lands at ~65%, the centre of the 50–75%
 * shape zone.
 *
 * Past the target, yeast keep exhaling CO2 well after the ideal pull time —
 * Buehler's "Bread Science" describes severely overproofed dough continuing
 * to swell for hours, long past any "100% risen" notion, before the gluten
 * net (weakened by falling pH and protease activity) finally fails and the
 * structure collapses. Each extra multiple of the target time still adds
 * volume, but with steeply diminishing returns as gas escapes through the
 * failing net nearly as fast as it's produced — modeled as a log curve so it
 * keeps climbing for severe overproofing instead of flattening out near 100%.
 * Capped at 350%, roughly the volume a dough reaches just before structural
 * collapse, past which "rise" stops being a meaningful measurement.
 */
export function estimatedRise(elapsedMinutes: number, targetMinutes: number): number {
  if (targetMinutes <= 0 || elapsedMinutes <= 0) return 0;
  const f = elapsedMinutes / targetMinutes;
  const sigmoid = (x: number) => 1 / (1 + Math.exp(-9 * (x - 0.52)));
  const base = sigmoid(0);
  const atOne = sigmoid(1) - base;
  if (f <= 1) {
    const pct = ((sigmoid(f) - base) / atOne) * 65;
    return Math.round(Math.max(0, pct));
  }
  const overTime = f - 1; // multiples of target spent overproofing
  const pct = 65 + 70 * Math.log2(1 + overTime);
  return Math.round(Math.min(350, pct));
}

export interface FoldLatenessAdvice {
  title: string;
  body: string;
}

/**
 * A stored-°F temperature as a bare number string in the display unit.
 *
 * °C carries a half-degree, and that's deliberate. Temperatures are stored in
 * °F and the Dial's detents are 1°F — which is 0.56°C. Rounding those to whole
 * °C meant 14 of the dial's 32 steps displayed no change at all: the baker
 * feels a haptic tick, sees the same number, and concludes the control is
 * broken. Half-degrees make every detent land somewhere visible (0 dead steps
 * across the 58–90°F range) without inventing precision the dial doesn't have.
 */
export function tempValue(tempF: number, unit: 'F' | 'C' = 'F'): string {
  if (unit !== 'C') return String(tempF);
  const halves = Math.round((((tempF - 32) * 5) / 9) * 2) / 2;
  return Number.isInteger(halves) ? String(halves) : halves.toFixed(1);
}

/** Format a stored-°F temperature in the user's display unit. */
export function formatTemp(tempF: number, unit: 'F' | 'C' = 'F'): string {
  return `${tempValue(tempF, unit)}°${unit}`;
}

/**
 * Reassurance + a sourced suggestion when a fold reminder has gone unanswered
 * for a while — the push notification may have been delayed by Android/iOS
 * background throttling, or the baker was just busy. Cites the Q10 rule
 * (docs/references) since the natural fix is adjusting the planned interval
 * for kitchen temperature, not panicking about the dough.
 */
export function foldLatenessAdvice(
  lateMinutes: number,
  kitchenTempF: number,
  unit: 'F' | 'C' = 'F',
): FoldLatenessAdvice {
  const warm = kitchenTempF >= 78;
  const kitchen = formatTemp(kitchenTempF, unit);
  const baseline = unit === 'C' ? '26°C' : '78°F';
  const delta = unit === 'C' ? '8°C' : '15°F';
  return {
    title: `Running ${lateMinutes} min late — that's okay`,
    body: warm
      ? `A few extra minutes won't hurt a fold — the dough keeps working the whole time. Since your kitchen's ${kitchen}, fermentation runs faster than the ${baseline} baseline (the Q10 rule: roughly 2× faster per ${delta} warmer), so if this keeps happening, try a shorter interval next bake.`
      : `A few extra minutes won't hurt a fold — the dough keeps working the whole time. Since your kitchen's ${kitchen}, fermentation runs slower than the ${baseline} baseline (the Q10 rule: roughly 2× slower per ${delta} cooler), so a longer interval next bake may fit your schedule better.`,
  };
}

// A typical sourdough at ~78°F finishes bulk in about 4 hours. Fermentation
// rate roughly doubles for every 15°F of warmth (Q10 ≈ 2 over ~8°C), which is
// the rule behind every baker's temperature table.
const BASELINE_MINUTES = 240;
const BASELINE_TEMP_F = 78;
const DOUBLING_DELTA_F = 15;

export interface BulkSuggestion {
  minutes: number;
  /** Plain-language explanation shown under the suggestion. */
  reason: string;
}

function median(sorted: number[]): number {
  return sorted[Math.floor(sorted.length / 2)];
}

/** How much longer (>1) or shorter (<1) bulk takes at tempF than at 78°F. */
function tempFactorAt(tempF: number): number {
  return Math.pow(2, (BASELINE_TEMP_F - tempF) / DOUBLING_DELTA_F);
}

/**
 * A logged bake's bulk time translated to "typical dough at 78°F", so bakes
 * made at different temperatures or with different formulas can be compared.
 * Bakes logged before temperature/dough details were saved are read as 78°F
 * and typical dough, which is what the timer assumed for them before.
 */
function toTypicalAt78(log: { bulkDurationMinutes: number; doughTempF?: number; doughDetails?: DoughDetails }): number {
  const at78 = log.bulkDurationMinutes / tempFactorAt(log.doughTempF ?? BASELINE_TEMP_F);
  return Math.max(30, typicalEquivalent(at78, log.doughDetails ?? TYPICAL_DOUGH));
}

/**
 * Suggest a bulk duration from the kitchen temperature, the dough's formula
 * and what the user's own logged bakes turned out like. Priority: their
 * history of good bakes beats the generic baseline; their most recent miss
 * nudges the number. Everything is worked out for a typical dough at 78°F,
 * then adjusted for this dough (lib/doughDetails.ts) and this temperature.
 */
export function suggestBulk(
  tempF: number,
  logs: BakeLog[],
  unit: 'F' | 'C' = 'F',
  details: DoughDetails = TYPICAL_DOUGH,
): BulkSuggestion {
  const properLogs = logs.filter((l) => l.diagnosis === 'properly_fermented');
  const proper = properLogs.map(toTypicalAt78).sort((a, b) => a - b);

  let base = proper.length > 0 ? median(proper) : BASELINE_MINUTES;
  const reasonParts: string[] = [];

  if (proper.length > 0) {
    const actual = properLogs.map((l) => l.bulkDurationMinutes).sort((a, b) => a - b);
    reasonParts.push(
      `your ${proper.length} dialed-in bake${proper.length !== 1 ? 's' : ''} averaged ~${Math.round(median(actual) / 60 * 10) / 10}h`,
    );
  }

  // Course-correct off the most recent diagnosed bake: if it missed, lean
  // the suggestion away from that miss.
  const last = logs[0];
  if (last) {
    const lastBase = toTypicalAt78(last);
    if (last.diagnosis === 'under_fermented') {
      base = Math.max(base, lastBase * 1.15);
      reasonParts.push('last bake was under-fermented, so going longer');
    } else if (last.diagnosis === 'slightly_under') {
      base = Math.max(base, lastBase * 1.08);
      reasonParts.push('last bake was a touch under, nudging longer');
    } else if (last.diagnosis === 'over_fermented') {
      base = Math.min(base, lastBase * 0.85);
      reasonParts.push('last bake was over-fermented, so pulling back');
    } else if (last.diagnosis === 'slightly_over') {
      base = Math.min(base, lastBase * 0.93);
      reasonParts.push('last bake was a touch over, nudging shorter');
    }
  }

  reasonParts.push(...doughReasons(details));

  const tempFactor = tempFactorAt(tempF);
  if (tempF <= BASELINE_TEMP_F - 3) {
    reasonParts.push(`${formatTemp(tempF, unit)} kitchen ferments slower`);
  } else if (tempF >= BASELINE_TEMP_F + 3) {
    reasonParts.push(`${formatTemp(tempF, unit)} kitchen ferments faster`);
  }

  const raw = adjustForDough(base, details) * tempFactor;
  const minutes = Math.min(720, Math.max(60, Math.round(raw / 15) * 15));

  const reason =
    reasonParts.length > 0
      ? reasonParts.join(' · ')
      : `typical dough at ${formatTemp(tempF, unit)}`;

  return { minutes, reason };
}

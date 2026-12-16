/**
 * DoughDetailsSection — optional formula numbers inside the bake plan card.
 * Collapsed by default to a one-line summary, so a baker who doesn't care
 * never has to touch it; typical defaults apply until they do.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { C } from '@/components/theme';
import { AppText } from '@/components/ui/AppText';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Ruler } from '@/components/ui/Ruler';
import { Squish } from '@/components/ui/Squish';
import {
  DOUGH_RANGES,
  FLOUR_PRESETS,
  isTypicalDough,
  summarizeDough,
  type DoughDetails,
} from '@/lib/doughDetails';

interface Props {
  value: DoughDetails;
  onChange: (patch: Partial<DoughDetails>) => void;
  onReset: () => void;
}

const wholePct = (v: number) => `${v}%`;
const tenthsPct = (v: number) => `${(v / 10).toFixed(1)}%`;

function Row({ label, hint, value, children }: { label: string; hint: string; value: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <AppText role="label">{label}</AppText>
        <AppText role="emphasis" color={C.accent} style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </AppText>
      </View>
      <AppText role="caption" color={C.textMuted} style={{ marginTop: 2 }}>
        {hint}
      </AppText>
      {children}
    </View>
  );
}

export function DoughDetailsSection({ value, onChange, onReset }: Props) {
  const [open, setOpen] = useState(false);
  const typical = isTypicalDough(value);
  const protein = Math.round(value.proteinPct * 10);

  return (
    <View style={{ marginTop: 14 }}>
      <Squish
        onPress={() => setOpen((o) => !o)}
        accessibilityLabel={open ? 'Hide dough details' : 'Show dough details'}
        accessibilityHint="Optional hydration, starter, flour, whole grain and salt">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="drop" size={13} color={C.textMuted} />
          <AppText role="label" style={{ flex: 1 }}>
            Dough details (optional)
          </AppText>
          <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
            <Icon name="chevronRight" size={14} color={C.textMuted} />
          </View>
        </View>
        <AppText role="caption" color={C.textMuted} style={{ marginTop: 4 }}>
          {typical ? `Typical: ${summarizeDough(value)}` : summarizeDough(value)}
        </AppText>
      </Squish>

      {open && (
        <View>
          <AppText role="caption" color={C.textMuted} style={{ marginTop: 10 }}>
            Baker’s percentages: each is a share of the total flour weight. These shape how the dough looks under the
            microscope, not the timer.
          </AppText>

          <Row
            label="Hydration"
            hint="Wetter dough opens a bigger, more irregular crumb."
            value={wholePct(Math.round(value.hydration * 100))}>
            <Ruler
              value={Math.round(value.hydration * 100)}
              {...DOUGH_RANGES.hydration}
              majorEvery={5}
              onChange={(v) => onChange({ hydration: v / 100 })}
              format={wholePct}
              accessibilityLabel="Hydration, percent of flour"
            />
          </Row>

          <Row
            label="Starter"
            hint="More starter brings more yeast and bacteria from the start."
            value={wholePct(Math.round(value.inoculation * 100))}>
            <Ruler
              value={Math.round(value.inoculation * 100)}
              {...DOUGH_RANGES.inoculation}
              majorEvery={5}
              onChange={(v) => onChange({ inoculation: v / 100 })}
              format={wholePct}
              accessibilityLabel="Starter, percent of flour"
            />
          </Row>

          <Row
            label="Flour protein"
            hint="Stronger flour holds gas longer. Check the bag’s nutrition label."
            value={tenthsPct(protein)}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {FLOUR_PRESETS.map((f) => (
                <Chip
                  key={f.label}
                  label={f.label}
                  sub={`${f.proteinPct.toFixed(1)}%`}
                  selected={protein === Math.round(f.proteinPct * 10)}
                  onPress={() => onChange({ proteinPct: f.proteinPct })}
                  accessibilityLabel={`${f.label} flour, ${f.proteinPct.toFixed(1)} percent protein`}
                />
              ))}
            </View>
            <Ruler
              value={protein}
              {...DOUGH_RANGES.protein}
              majorEvery={10}
              onChange={(v) => onChange({ proteinPct: v / 10 })}
              format={tenthsPct}
              accessibilityLabel="Flour protein percent"
            />
          </Row>

          <Row
            label="Whole grain"
            hint="Bran cuts through gluten and feeds the microbes."
            value={wholePct(Math.round(value.wholeGrain * 100))}>
            <Ruler
              value={Math.round(value.wholeGrain * 100)}
              {...DOUGH_RANGES.wholeGrain}
              majorEvery={4}
              onChange={(v) => onChange({ wholeGrain: v / 100 })}
              format={wholePct}
              accessibilityLabel="Whole grain, percent of flour"
            />
          </Row>

          <Row
            label="Salt"
            hint="Salt tightens gluten and slows the microbes."
            value={tenthsPct(Math.round(value.salt * 1000))}>
            <Ruler
              value={Math.round(value.salt * 1000)}
              {...DOUGH_RANGES.salt}
              majorEvery={5}
              onChange={(v) => onChange({ salt: v / 1000 })}
              format={tenthsPct}
              accessibilityLabel="Salt, percent of flour"
            />
          </Row>

          {!typical && (
            <View style={{ flexDirection: 'row', marginTop: 14 }}>
              <Chip label="Reset to typical" icon="undo" onPress={onReset} accessibilityLabel="Reset dough details to typical values" />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

/**
 * GetTheAppSheet — what a web-preview visitor sees when they reach for a
 * feature only the installed app can deliver (timers that must ring on a
 * locked phone, the on-device crumb model).
 *
 * Why the gate exists: browsers pause or throttle timers in background tabs
 * and on locked screens, and iOS Safari can't schedule local notifications at
 * all. A fold reminder that silently doesn't fire costs a baker their dough,
 * so the web preview says so plainly instead of pretending.
 *
 * Only ever shown when Platform.OS === 'web'; native builds never render it.
 */
import { Linking, View } from 'react-native';
import { C } from '@/components/theme';
import { APP_LINKS, visitorPlatform } from '@/lib/appLinks';
import { AppText } from './ui/AppText';
import { DoughButton } from './ui/DoughButton';
import { Icon, type IconName } from './ui/Icon';
import { Sheet } from './ui/Sheet';

export type AppOnlyFeature = 'bulk' | 'autolyse' | 'scan';

const COPY: Record<
  AppOnlyFeature,
  { title: string; why: string; perks: { icon: IconName; text: string }[]; previewLabel: string; previewSub: string }
> = {
  bulk: {
    title: 'Bulk timing needs the app',
    why:
      'Bulk runs for hours. Browsers pause timers when you switch tabs or lock your phone, so a web page can’t promise to wake you for a fold. The app can.',
    perks: [
      { icon: 'fold', text: 'Fold reminders that ring with your phone locked' },
      { icon: 'clock', text: 'An end-of-bulk alert, right on time' },
      { icon: 'bubbles', text: 'Live bulk progress in your notifications (Android)' },
    ],
    previewLabel: 'Preview the timer anyway',
    previewSub: 'No alarms. Keep this tab open.',
  },
  autolyse: {
    title: 'Autolyse alarms need the app',
    why:
      'The autolyse timer rings when it’s time to add your levain. Browsers can’t reliably ring once the tab is in the background or your screen is off. The app can.',
    perks: [
      { icon: 'flask', text: 'An alarm the moment your autolyse is done' },
      { icon: 'fold', text: 'Then fold reminders all through bulk' },
    ],
    previewLabel: 'Preview the timer anyway',
    previewSub: 'No alarm. Keep this tab open.',
  },
  scan: {
    title: 'Crumb scans need the app',
    why:
      'The app reads your crumb with a trained model that runs right on your phone, offline and private. The web preview doesn’t include that model, so a scan here is only a rough guess.',
    perks: [
      { icon: 'camera', text: 'Under, just right, or over? Read straight from a photo' },
      { icon: 'shelf', text: 'Every loaf saved to your shelf with its stats' },
    ],
    previewLabel: 'Try a rough web scan',
    previewSub: 'Less accurate than the app',
  },
};

const STORES = {
  android: { name: 'Google Play', verb: 'Get it on' },
  ios: { name: 'App Store', verb: 'Download on the' },
} as const;

function StoreButton({ store, primary }: { store: 'android' | 'ios'; primary: boolean }) {
  const url = APP_LINKS[store];
  const { name, verb } = STORES[store];
  const fg = primary ? C.onAccent : C.onCream;
  return (
    <DoughButton
      label={name}
      onPress={() => {
        if (url) Linking.openURL(url).catch(() => {});
      }}
      disabled={!url}
      variant={primary ? 'honey' : 'cream'}
      size="lg"
      accessibilityLabel={url ? `${verb} ${name}` : `${name}: coming soon`}
      style={{ paddingVertical: 18, opacity: url ? 1 : 0.6 }}>
      <View style={{ alignItems: 'center', gap: 1 }}>
        <AppText role="caption" color={fg} style={{ opacity: 0.7, fontWeight: '600' }}>
          {url ? verb : 'Coming soon to'}
        </AppText>
        <AppText role="title" color={fg} style={{ fontSize: 23, fontWeight: '800', letterSpacing: -0.3 }}>
          {name}
        </AppText>
      </View>
    </DoughButton>
  );
}

interface GetTheAppSheetProps {
  /** Which app-only feature was tapped; null hides the sheet. */
  feature: AppOnlyFeature | null;
  onClose: () => void;
  /** Carry on in the browser with the reduced web version of the feature. */
  onPreview: () => void;
}

export function GetTheAppSheet({ feature, onClose, onPreview }: GetTheAppSheetProps) {
  const copy = COPY[feature ?? 'bulk'];
  // The visitor's own phone first; on a desktop, Android leads (the app's
  // most complete platform: it alone has the live notification panel).
  const order: ('android' | 'ios')[] = visitorPlatform() === 'ios' ? ['ios', 'android'] : ['android', 'ios'];

  return (
    <Sheet visible={feature !== null} onClose={onClose} title={copy.title}>
      <AppText role="body" color={C.textMuted} style={{ marginBottom: 14 }}>
        {copy.why}
      </AppText>
      <View style={{ gap: 9, marginBottom: 20 }}>
        {copy.perks.map((p) => (
          <View key={p.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name={p.icon} size={16} color={C.accent} />
            <AppText role="body" color={C.text} style={{ flex: 1 }}>
              {p.text}
            </AppText>
          </View>
        ))}
      </View>
      <View style={{ gap: 10 }}>
        {order.map((s, i) => (
          <StoreButton key={s} store={s} primary={i === 0} />
        ))}
        <DoughButton
          label={copy.previewLabel}
          sub={copy.previewSub}
          onPress={onPreview}
          variant="quiet"
          size="md"
          style={{ marginTop: 4 }}
        />
      </View>
    </Sheet>
  );
}

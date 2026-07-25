/**
 * useReducedMotion — one honest answer to "should this thing move?".
 *
 * The app leans hard on ambient motion (breathing dots, rising bubbles, the
 * microscopy scene, press springs). For a baker with vestibular sensitivity
 * that's not atmosphere, it's a headache — and both platforms already have a
 * system switch for it: iOS/Android "Reduce Motion" and, on the web, the
 * `prefers-reduced-motion` media query.
 *
 * The rule we apply when it's on (see docs/design-modernization-plan.md and
 * the R1 entry in docs/DESIGN-REFINEMENT-HANDOFF.md):
 *   - ambient loops stop — a breathing dot just sits at full strength
 *   - decorative motion is dropped entirely — bubbles simply don't render
 *   - transitions become instant state changes, never half-speed ones
 *   - the fermentation scene holds a single still frame
 * Nothing is *removed* from the interface; it only stops moving.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

const WEB_QUERY = '(prefers-reduced-motion: reduce)';

function webMediaQuery(): MediaQueryList | null {
  if (Platform.OS !== 'web') return null;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(WEB_QUERY);
}

/** Read the current setting synchronously where we can, so the first paint is already correct. */
function initialValue(): boolean {
  return webMediaQuery()?.matches ?? false;
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(initialValue);

  useEffect(() => {
    // Web: matchMedia is authoritative and updates live.
    const mq = webMediaQuery();
    if (mq) {
      const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
      mq.addEventListener('change', onChange);
      setReduced(mq.matches);
      return () => mq.removeEventListener('change', onChange);
    }

    // Native: async initial read, then listen for the user flipping the switch
    // while the app is open (a long bake means the app sits open for hours).
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive) setReduced(value);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  return reduced;
}

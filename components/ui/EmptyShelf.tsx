/**
 * EmptyShelf — the illustration for a shelf with no bakes on it yet.
 *
 * The plan (§4.5) asked for "an empty wooden shelf, one hopeful bubble"
 * instead of a glyph in a rounded square. The shelf is drawn in the app's own
 * line language — round straw strokes, parchment fills — with a dashed loaf
 * resting on it: not a loaf you have, a loaf you're going to make. The bubble
 * drifts up out of it, because something is already working.
 *
 * The bubble is a plain View layered over the SVG rather than an animated
 * <Circle>. Animating SVG attributes means useNativeDriver: false, which
 * re-renders this subtree every frame on the JS thread; a transform on a View
 * runs on the native driver and costs nothing. Under Reduce Motion it holds
 * still instead of looping.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import { C } from '@/components/theme';
import { useReducedMotion } from './useReducedMotion';

const W = 168;
const H = 124;
const BUBBLE = 11;
const BUBBLE_RISE = 38; // px travelled, from just above the loaf upward

export function EmptyShelf() {
  const rise = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      rise.setValue(0.45); // parked mid-flight
      return;
    }
    const loop = Animated.loop(
      Animated.timing(rise, {
        toValue: 1,
        duration: 5200,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
      { resetBeforeIteration: true },
    );
    loop.start();
    return () => loop.stop();
  }, [rise, reduced]);

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: W, height: H }}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* the loaf that isn't there yet — dashed, resting where it will sit */}
        <Path
          d="M 56 82 Q 56 50 84 50 Q 112 50 112 82 Z"
          stroke={C.straw}
          strokeOpacity={0.42}
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeDasharray="5 5"
          fill="rgba(201,179,126,0.05)"
        />
        {/* two scoring slashes, same ghost weight */}
        <Line x1={72} y1={70} x2={80} y2={60} stroke={C.straw} strokeOpacity={0.3} strokeWidth={1.6} strokeLinecap="round" />
        <Line x1={86} y1={72} x2={94} y2={62} stroke={C.straw} strokeOpacity={0.3} strokeWidth={1.6} strokeLinecap="round" />

        {/* the shelf: a plank, its grain, and two brackets */}
        <Rect x={18} y={82} width={132} height={9} rx={3} fill="rgba(201,179,126,0.13)" />
        <Rect
          x={18}
          y={82}
          width={132}
          height={9}
          rx={3}
          stroke={C.straw}
          strokeOpacity={0.75}
          strokeWidth={1.8}
          fill="none"
        />
        <Line x1={34} y1={86.5} x2={62} y2={86.5} stroke={C.straw} strokeOpacity={0.28} strokeWidth={1} strokeLinecap="round" />
        <Line x1={94} y1={86.5} x2={128} y2={86.5} stroke={C.straw} strokeOpacity={0.28} strokeWidth={1} strokeLinecap="round" />
        <Path
          d="M 36 91 L 36 104 M 132 91 L 132 104"
          stroke={C.straw}
          strokeOpacity={0.55}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      </Svg>

      {/* one hopeful bubble, drifting up out of the loaf-to-be */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 99,
          top: 48,
          width: BUBBLE,
          height: BUBBLE,
          borderRadius: BUBBLE / 2,
          backgroundColor: 'rgba(232,163,61,0.16)',
          borderWidth: 1.4,
          borderColor: C.accent,
          opacity: rise.interpolate({ inputRange: [0, 0.15, 0.72, 1], outputRange: [0, 0.95, 0.8, 0] }),
          transform: [
            { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, -BUBBLE_RISE] }) },
            { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.1] }) },
          ],
        }}>
        {/* specular highlight, same as the timer screen's bubbles */}
        <View
          style={{
            position: 'absolute',
            top: 1.6,
            left: 2,
            width: 3,
            height: 3,
            borderRadius: 1.5,
            backgroundColor: 'rgba(255,251,240,0.9)',
          }}
        />
      </Animated.View>
    </View>
  );
}

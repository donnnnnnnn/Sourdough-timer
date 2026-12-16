const noop = () => null;
module.exports = {
  Platform: { OS: 'android', select: (o) => (o.android ?? o.native ?? o.default) },
  View: noop, Text: noop, StyleSheet: { create: (s) => s },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  NativeModules: {}, findNodeHandle: () => null,
};

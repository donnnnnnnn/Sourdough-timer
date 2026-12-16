const noop = () => {}; const h = () => null;
module.exports = { __esModule: true, default: { createElement: h }, createElement: h, useEffect: noop, useLayoutEffect: noop,
  useMemo: (f) => f(), useRef: (v) => ({ current: v }), useState: (v) => [v, noop], useCallback: (f) => f,
  useSyncExternalStore: (s, g) => g(), Component: class {}, jsx: h, jsxs: h, Fragment: 'f' };

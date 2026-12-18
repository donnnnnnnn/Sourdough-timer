/**
 * Where the web preview sends people to install the real app.
 *
 * The app isn't listed in either store yet, so both are null — the download
 * buttons in GetTheAppSheet then read "Coming soon" instead of linking.
 * Once a listing is live, paste its URL here and redeploy the web preview:
 *   android: 'https://play.google.com/store/apps/details?id=<your.package.id>'
 *   ios:     'https://apps.apple.com/app/id<numeric-app-id>'
 */
export const APP_LINKS: { android: string | null; ios: string | null } = {
  android: null,
  ios: null,
};

/** Which phone the web visitor is on, so the matching store button goes first. */
export function visitorPlatform(): 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  // iPadOS 13+ reports itself as a Mac; touch support gives it away.
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

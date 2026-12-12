/**
 * Owner opt-out: keeps your own visits out of GA4 and Vercel Web Analytics.
 *
 * Open any page with `?notrack=1` once in a browser and that browser stops
 * reporting to both. `?notrack=0` turns reporting back on. The flag lives in
 * localStorage, so it is per browser and per device: do it once on each
 * phone and laptop you use. Safari can clear site storage after about a week
 * without a visit; if your visits show up again, open the link again.
 *
 * Why not GA's "internal traffic" IP filter: a home IP changes, a phone on
 * cellular has a different one, and Vercel Web Analytics has no IP filter.
 */

export const GA_MEASUREMENT_ID = 'G-75TZ2JD6DS';

export const ANALYTICS_OPT_OUT_KEY = 'bujasaju:notrack';

/**
 * Inline script for the root layout. It runs while the HTML is parsed, so it
 * always comes before the GA tag (@next/third-parties loads that after
 * hydration). gtag.js sends nothing while `window['ga-disable-<ID>']` is
 * true, which also covers the `window.gtag('event', ...)` calls in
 * trackEvent.
 */
export const ANALYTICS_OPT_OUT_SCRIPT = `(function(){try{var k=${JSON.stringify(
  ANALYTICS_OPT_OUT_KEY,
)};var p=new URLSearchParams(location.search).get('notrack');if(p==='1')localStorage.setItem(k,'1');else if(p==='0')localStorage.removeItem(k);if(localStorage.getItem(k)==='1')window[${JSON.stringify(
  `ga-disable-${GA_MEASUREMENT_ID}`,
)}]=true;}catch(e){}})();`;

/** True when this browser has opted out. Client-side only. */
export function isAnalyticsOptedOut(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(ANALYTICS_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

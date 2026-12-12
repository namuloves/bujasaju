'use client';

import { Analytics } from '@vercel/analytics/next';
import { isAnalyticsOptedOut } from '@/lib/analyticsOptOut';

/**
 * Vercel Web Analytics with the owner opt-out (see lib/analyticsOptOut.ts).
 * beforeSend runs for page views and for custom `track()` events, so
 * returning null drops both. This is a client component because beforeSend
 * is a function, and a server component can't pass a function as a prop.
 */
export default function VercelAnalytics() {
  return <Analytics beforeSend={(event) => (isAnalyticsOptedOut() ? null : event)} />;
}

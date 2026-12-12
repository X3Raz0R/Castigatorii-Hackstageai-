/**
 * Counts what the WebView downloads outside our own fetch wrapper: chat photos
 * and voice notes (<img>, <audio>), and map tiles and glyphs fetched by
 * maplibre. Uses Resource Timing; requests to the Supabase API are skipped
 * because countingFetch already counts them, and bundled same-origin assets
 * cost no network at all.
 *
 * Cross-origin servers that do not send Timing-Allow-Origin report a size of
 * 0, so this can under-count; it never double-counts.
 */
export function watchResourceBytes(apiOrigin: string, count: (down: number) => void): () => void {
  if (typeof PerformanceObserver === 'undefined' || typeof location === 'undefined') return () => {};
  const own = location.origin;
  const api = apiOrigin.replace(/\/+$/, '');
  const observer = new PerformanceObserver((list) => {
    let bytes = 0;
    for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
      const url = entry.name;
      if (url.startsWith(own) || url.startsWith('data:') || url.startsWith('blob:')) continue;
      // The Supabase client's own requests go through countingFetch; storage downloads by <img>/<audio> do not.
      if (url.startsWith(api) && (entry.initiatorType === 'fetch' || entry.initiatorType === 'xmlhttprequest')) continue;
      bytes += entry.transferSize || entry.encodedBodySize || 0;
    }
    if (bytes > 0) count(bytes);
  });
  try {
    observer.observe({ type: 'resource', buffered: false });
  } catch {
    return () => {};
  }
  // A full timing buffer (250 entries by default) stops new entries in some WebViews.
  const clear = (): void => performance.clearResourceTimings?.();
  performance.addEventListener?.('resourcetimingbufferfull', clear);
  return () => {
    observer.disconnect();
    performance.removeEventListener?.('resourcetimingbufferfull', clear);
  };
}

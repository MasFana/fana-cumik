/**
 * Images load straight from the source host, because a proxied image costs one Worker request
 * and a chapter has 20-70 pages. `referrerpolicy="no-referrer"` on the <img> gets around the
 * hotlink protection of Asura, Vortex and Komikindo; /api/proxy catches the rest, for example a
 * reader whose ISP blocks the host (nhentai in Indonesia).
 */
export function proxyImage(url: string, source: string): string {
	return url ? `/api/proxy?url=${encodeURIComponent(url)}&source=${source}` : '';
}

/**
 * <img onerror>: retry once through the proxy. Returns false when the proxy URL also failed, so
 * the caller can show its own error state.
 */
export function onImageError(event: Event, url: string, source: string): boolean {
	const img = event.currentTarget as HTMLImageElement | null;
	if (!img || !url || img.dataset.viaProxy) return false;
	img.dataset.viaProxy = '1';
	img.src = proxyImage(url, source);
	return true;
}

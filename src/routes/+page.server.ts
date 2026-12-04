/**
 * Home Page - Server Load Function
 *
 * Fetches popular manga from the default source.
 */

import { getAllSources, getSource, getSourceList } from '$lib/server/sources';
import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

const knownSourceIds = new Set(getSourceList().map((s) => s.id));

export const load: PageServerLoad = async ({ url, cookies, setHeaders }) => {
	const sourceParam = url.searchParams.get('source');

	// bare / + saved source in cookie: skip the asura scrape and 302 to the real source
	if (sourceParam === null) {
		const saved = cookies.get('fana_impl');
		if (saved && knownSourceIds.has(saved)) redirect(302, `/?source=${saved}`);
	}

	// Get source from URL params, fallback to asura if none specified
	const sourceId = sourceParam || 'asura';
	const page = Math.max(1, parseInt(url.searchParams.get('page') || '1') || 1);
	const query = url.searchParams.get('q') || '';

	try {
		const adapter = getSource(sourceId);
		const sources = getAllSources();

		// Fetch manga based on search or popular
		const mangas = query ? await adapter.searchManga(query) : await adapter.getLatestManga(page);

		// Cache popular listings for 30 minutes
		setHeaders({
			'Cache-Control': query
				? 'public, max-age=60, s-maxage=300'
				: 'public, max-age=300, s-maxage=1800'
		});

		return {
			mangas,
			sources: sources.map((s) => ({ id: s.id, name: s.name })),
			currentSource: sourceId,
			currentPage: page,
			searchQuery: query,
			error: null
		};
	} catch (e) {
		console.error('Failed to load manga:', e);
		// Return graceful error instead of 500 so UI can show fallback
		const sources = getAllSources();
		return {
			mangas: [],
			sources: sources.map((s) => ({ id: s.id, name: s.name })),
			currentSource: sourceId,
			currentPage: page,
			searchQuery: query,
			error: 'Failed to load manga from this source. Try another source.'
		};
	}
};

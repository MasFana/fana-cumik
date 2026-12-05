/**
 * Manga Detail Page - Server Load Function
 *
 * Fetches full manga details including chapter list from the
 * appropriate source adapter. Implements edge caching for performance.
 */

import { getSource } from '$lib/server/sources';
import { ago } from '$lib/server/chapter-date';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	const { source, id } = params;
	// No id at all (/manga/<source>): nothing to look up, so answer 404 instead of an empty page.
	if (!id) throw error(404, { message: 'Not found' });

	// The [...id] catch-all gives us the full path, reconstruct with leading slash
	const mangaId = `/${id}`;

	try {
		const adapter = getSource(source);
		const manga = await adapter.getMangaDetails(mangaId);
		const chapters = (manga.chapters || []).map((ch) => ({ ...ch, date: ago(ch.date || '') }));

		// Caching Strategy:
		// - Browser cache: 10 minutes (max-age=600)
		// - CDN cache: 1 hour (s-maxage=3600)
		// - Stale-while-revalidate: 1 minute (serve stale while fetching fresh)
		setHeaders({
			'Cache-Control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=60'
		});

		return { manga: { ...manga, chapters }, source };
	} catch (e) {
		console.error(`Failed to fetch manga ${mangaId} from ${source}:`, e);
		throw error(404, {
			message: 'Manga not found',
			...(e instanceof Error && { detail: e.message })
		});
	}
};

/**
 * Chapter Reader Page - Server Load Function
 *
 * Fetches all page images for a specific chapter.
 * Also fetches manga metadata for history tracking and chapter navigation.
 * Implements aggressive caching since chapter content rarely changes.
 */

import { getSource } from '$lib/server/sources';
import { ago } from '$lib/server/chapter-date';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import debug from '$lib/utils/debug';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	const { source, id } = params;
	// No id at all (/read/<source>): no chapter to read, so answer 404 instead of an empty page.
	if (!id) throw error(404, { message: 'Not found' });

	// The [...id] catch-all gives us the full path as an array, reconstruct with slashes
	const chapterId = `/${Array.isArray(id) ? id.join('/') : id}`;

	// Remove the chapter part from the ID to get the manga ID. Anchoring on the last
	// "/chapter" segment keeps slugs that merely start with "ch" (Komiku's
	// /manga/chronicles-.../) intact. WeebCentral's /chapters/<ULID> has no manga id in
	// its path, so the strip empties it; fall back to the chapter path, which the
	// adapter resolves back to its series page.
	const stripped = chapterId.replace(/^([\s\S]*)\/(?:chapter|ch|episode|ep)s?[-/_][\s\S]*$/i, '$1');
	const mangaId = stripped || chapterId;
	// For History
	const mangaSlug = mangaId.startsWith('/') ? mangaId.slice(1) : mangaId;

	try {
		const adapter = getSource(source);

		// Fetch chapter pages and manga details in parallel
		const [pages, mangaDetails] = await Promise.all([
			adapter.getChapterPages(chapterId),
			adapter.getMangaDetails(mangaId).catch((e) => {
				debug.error(`[Reader] Failed to fetch manga details:`, e);
				return null;
			})
		]);

		if (!pages || pages.length === 0) {
			// Return empty pages with error flag instead of throwing 404
			return {
				pages: [],
				source,
				chapterId,
				mangaInfo: mangaDetails
					? {
							id: mangaDetails.id,
							title: mangaDetails.title,
							cover: mangaDetails.cover,
							slug: mangaDetails.id.replace(/^\//, '')
						}
					: {
							id: mangaId,
							title: mangaSlug.replace(/-/g, ' '),
							cover: '',
							slug: mangaSlug
						},
				chapters: mangaDetails?.chapters || [],
				currentChapter: null,
				prevChapter: null,
				nextChapter: null,
				error: 'Chapter not found or has no pages'
			};
		}

		// Extract current chapter info from chapter list, with one date label for all sources
		const parsedChapters = (mangaDetails?.chapters || []).map((ch) => ({
			...ch,
			date: ago(ch.date || '')
		}));

		// Try exact match first, then loose match
		let currentChapterIndex = parsedChapters.findIndex((ch) => ch.id === chapterId);

		if (currentChapterIndex === -1 && parsedChapters.length > 0) {
			// Fallback: match by ending (e.g. /chapter/1 vs /chapter-1 or missing prefix)
			currentChapterIndex = parsedChapters.findIndex(
				(ch) => ch.id.endsWith(chapterId) || chapterId.endsWith(ch.id)
			);
		}

		const currentChapter = parsedChapters[currentChapterIndex] || null;

		// Assumes Index 0 is Newest, Index N is Oldest
		const nextChapter = currentChapterIndex > 0 ? parsedChapters[currentChapterIndex - 1] : null; // Moves towards 0
		const prevChapter =
			currentChapterIndex < parsedChapters.length - 1
				? parsedChapters[currentChapterIndex + 1]
				: null; // Moves towards N

		// Caching Strategy:
		// Chapter content rarely changes, so we can cache longer
		// - Browser cache: 1 hour
		// - CDN cache: 24 hours
		setHeaders({
			'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=300'
		});

		return {
			pages,
			source,
			chapterId,
			mangaInfo: mangaDetails
				? {
						id: mangaDetails.id,
						title: mangaDetails.title,
						cover: mangaDetails.cover,
						slug: mangaDetails.id.replace(/^\//, '')
					}
				: {
						id: mangaId,
						title: mangaSlug.replace(/-/g, ' '),
						cover: '',
						slug: mangaSlug
					},
			chapters: parsedChapters,
			currentChapter,
			prevChapter,
			nextChapter
		};
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e; // Re-throw SvelteKit errors
		debug.error(`Failed to fetch chapter ${chapterId} from ${source}:`, e);
		throw error(404, { message: 'Chapter not found' });
	}
};

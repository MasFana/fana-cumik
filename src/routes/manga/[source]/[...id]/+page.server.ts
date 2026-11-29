/**
 * Manga Detail Page - Server Load Function
 *
 * Fetches full manga details including chapter list from the
 * appropriate source adapter. Implements edge caching for performance.
 */

import { getSource } from '$lib/server/sources';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Steps that make up one unit, smallest first: minutes per hour, hours per day, and so on. */
const UNITS: [size: number, name: string][] = [
	[60, 'minute'],
	[24, 'hour'],
	[7, 'day'],
	[4.35, 'week'],
	[12, 'month']
];

/** Sources emit ISO, `dd/mm/yyyy` (komiku) or `Dec 27, 2023` (asura, older rows). */
function parseDate(raw: string): { time: number; dateOnly: boolean } | null {
	const s = raw.trim();
	const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
	if (dmy) return { time: Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]), dateOnly: true };
	const time = Date.parse(s);
	return Number.isNaN(time) ? null : { time, dateOnly: /^\d{4}-\d{2}-\d{2}$/.test(s) };
}

const DAY = 86400000;

/**
 * One label for every source: "3 days ago". Text that is already relative ("last week",
 * "6 days, 1 hour") cannot be parsed and is shown unchanged.
 */
function ago(raw: string, now = Date.now()): string {
	const parsed = parseDate(raw);
	if (!parsed) return raw;
	const { time, dateOnly } = parsed;
	// A date without a time can only be told in whole days, in UTC.
	if (dateOnly) {
		const days = Math.round((Math.floor(now / DAY) * DAY - time) / DAY);
		if (days === 0) return 'today';
		const n = Math.abs(days);
		return `${n} day${n === 1 ? '' : 's'} ${days > 0 ? 'ago' : 'from now'}`;
	}
	const minutes = Math.abs(now - time) / 60000;
	if (minutes < 1) return 'just now';
	const suffix = time > now ? 'from now' : 'ago';
	let n = minutes;
	for (const [size, name] of UNITS) {
		if (n < size) {
			const v = Math.floor(n);
			return `${v} ${name}${v === 1 ? '' : 's'} ${suffix}`;
		}
		n /= size;
	}
	const years = Math.floor(n);
	return `${years} year${years === 1 ? '' : 's'} ${suffix}`;
}

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	const { source, id } = params;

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

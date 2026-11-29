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

const MINUTES: Record<string, number> = {
	minute: 1,
	hour: 60,
	day: 1440,
	week: 10080,
	month: 43800,
	year: 525600
};

/** The plain relative text some sources print: "23 minutes", "6 days, 1 hour". */
const RELATIVE =
	/^(?:(\d+)\s*(minute|hour|day|week|month|year)s?)(?:,?\s*(\d+)\s*(minute|hour|day|week|month|year)s?)?$/i;

/** Komiku prints a date only, on the WIB clock. */
const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const WIB = 7 * 3600000;
const DAY = 86400000;

/** The ladder from minutes up to years: "3 days ago", "2 years ago". */
function label(minutes: number, suffix: string): string {
	if (minutes < 1) return 'just now';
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

/**
 * One label for every source. Text that is already relative is converted word for word,
 * a bare date is counted in whole days, and anything else must be a timestamp.
 */
function ago(raw: string, now = Date.now()): string {
	const s = raw.trim();
	const rel = s.match(RELATIVE);
	if (rel) {
		const big = MINUTES[rel[2].toLowerCase()] * +rel[1];
		const small = rel[4] ? MINUTES[rel[4].toLowerCase()] * +rel[3] : 0;
		return label(big + small, 'ago');
	}
	const dmy = s.match(DMY);
	if (dmy) {
		const time = Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]);
		// The site's day starts 7 hours before UTC, so shift now onto that clock.
		const days = Math.round((Math.floor((now + WIB) / DAY) * DAY - time) / DAY);
		if (days === 0) return 'today';
		const n = Math.abs(days);
		return `${n} day${n === 1 ? '' : 's'} ${days > 0 ? 'ago' : 'from now'}`;
	}
	const time = Date.parse(s);
	return Number.isNaN(time)
		? raw
		: label(Math.abs(now - time) / 60000, time > now ? 'from now' : 'ago');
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

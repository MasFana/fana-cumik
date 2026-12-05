/**
 * KomikkitaSource.fetchAllPosts: one failed page must not end the chapter walk.
 *
 * The walk stops when a page answers with fewer than 100 rows (the last real page).
 * A page that threw used to look the same, so a single bad response dropped every
 * chapter behind it. A stubbed WP REST endpoint proves the walk carries on.
 */
import { KomikkitaSource } from '../src/lib/server/sources/impl/KomikkitaSource';

const PAGE_SIZE = 100;
const FULL_PAGES = 7; // pages 1..7 hold 100 rows, page 8 holds the last 40
const LAST_PAGE_ROWS = 40;
const TOTAL = FULL_PAGES * PAGE_SIZE + LAST_PAGE_ROWS;
const FAILED_PAGE = 2; // one page fails once, then answers normally

let failCount = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
	const page = Number(new URL(String(input)).searchParams.get('page'));
	if (page === FAILED_PAGE && failCount++ === 0) throw new Error('simulated network failure');
	if (page > FULL_PAGES + 1) return new Response('', { status: 400, statusText: 'Bad Request' });
	const rows = page <= FULL_PAGES ? PAGE_SIZE : LAST_PAGE_ROWS;
	const posts = Array.from({ length: rows }, (_, i) => ({
		id: (page - 1) * PAGE_SIZE + i,
		date: '2026-01-01T00:00:00',
		slug: `series-chapter-${(page - 1) * PAGE_SIZE + i + 1}`,
		title: { rendered: `Series Chapter ${(page - 1) * PAGE_SIZE + i + 1}` }
	}));
	return new Response(JSON.stringify(posts), { status: 200 });
}) as typeof fetch;

const s = new KomikkitaSource();
const posts = await (
	s as unknown as { fetchAllPosts(id: string): Promise<{ id: number }[]> }
).fetchAllPosts('1');
globalThis.fetch = realFetch;

let fail = 0;
const ok = (cond: boolean, msg: string) => {
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
	if (!cond) fail++;
};

console.log(`pages=${FULL_PAGES + 1} total=${TOTAL} failedPage=${FAILED_PAGE} got=${posts.length}`);
ok(
	posts.length === TOTAL - PAGE_SIZE,
	`every page after the failed one is still read (got ${posts.length}, page ${FAILED_PAGE} alone lost)`
);
ok(
	new Set(posts.map((p) => p.id)).size === posts.length,
	'no duplicated chapter row from a re-read page'
);
ok(failCount === 1, 'the failed page is not retried');
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

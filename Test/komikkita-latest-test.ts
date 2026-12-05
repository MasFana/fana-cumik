/**
 * getLatestManga must read the site's own series list: 20 series a page, newest update
 * first, one batch call that turns the card slugs into term ids. A page past the newest
 * ~50 series must stay full, so the list and not a post walk is the source.
 * getMangaDetails must read the category archive once: title and cover come from that page.
 * Live test: it reads komikkita.net.
 */
import { KomikkitaSource } from '../src/lib/server/sources/impl/KomikkitaSource';
let fail = 0;
const ok = (cond: boolean, msg: string) => {
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
	if (!cond) fail++;
};
let requests: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
	requests.push(String(input));
	return realFetch(input, init);
}) as typeof fetch;
const s = new KomikkitaSource();
const ids: string[] = [];
for (const page of [1, 2, 3, 4, 5]) {
	requests = [];
	const t = performance.now();
	const list = await s.getLatestManga(page);
	const ms = Math.round(performance.now() - t);
	const fresh = ids.length;
	ids.push(...list.map((m) => m.id));
	console.log(
		`page ${page}: ${list.length} cards, ${list.filter((m) => m.cover).length} covers, ${requests.length} requests, ${ms} ms, first ${list[0]?.id} ${list[0]?.title}`
	);
	ok(list.length >= 18, `page ${page} is full (got ${list.length} cards)`);
	ok(
		list.every((m) => /^\/category\/\d+$/.test(m.id) && m.sourceId === 'komikkita'),
		`page ${page} ids stay /category/<termId>`
	);
	ok(
		list.every((m) => m.cover.startsWith('https://') && m.cover.includes('resize=')),
		`page ${page} covers are card-sized absolute urls (${list.filter((m) => m.cover).length}/${list.length})`
	);
	ok(
		list.every((m) => m.title.length > 1 && !/chapter\s*\d/i.test(m.title)),
		`page ${page} titles are series names without the chapter number`
	);
	ok(new Set(list.map((m) => m.id)).size === list.length, `page ${page} has no duplicate card`);
	ok(!list.some((m) => ids.slice(0, fresh).includes(m.id)), `page ${page} repeats no earlier card`);
	ok(requests.length <= 3, `page ${page} took ${requests.length} requests (list + one id batch)`);
}
const front = await s.getLatestManga(1);
// A card slug is not the term id: the batch call must resolve it to the series id.
ok(
	front.some((m) => m.id === '/category/1775' && /^Mirror World/.test(m.title)),
	`the newest series is /category/1775 (got ${front[0]?.id} ${front[0]?.title})`
);
ok(
	new Set(ids).size === ids.length,
	`the five pages share no card (${new Set(ids).size}/${ids.length})`
);

// The archive page is read once: the cover comes from the html the title came from.
requests = [];
const t = performance.now();
const details = await s.getMangaDetails('/category/89');
const ms = Math.round(performance.now() - t);
const archive = requests.filter((u) => /komikkita\.net\/category\/[^/?]+/.test(u));
console.log(
	`details /category/89: ${requests.length} requests, ${archive.length} archive, ${details.chapters.length} chapters, ${ms} ms`
);
ok(requests.length === 7, `details /category/89 took ${requests.length} requests, was 8`);
ok(archive.length === 1, `the category archive is fetched once (got ${archive.length})`);
ok(
	details.cover.startsWith('https://'),
	`details cover from that page: ${details.cover.slice(0, 60)}`
);
ok(details.chapters.length > 100, `details chapters still read (got ${details.chapters.length})`);
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

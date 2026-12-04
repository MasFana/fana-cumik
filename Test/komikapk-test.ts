import { KomikapkSource } from '../src/lib/server/sources/impl/KomikapkSource';

const s = new KomikapkSource();
let fail = 0;
const ok = (cond: boolean, msg: string) => {
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
	if (!cond) fail++;
};

// 1. latest — /pustaka/semua/semua/terbaru/{page} (JSON-LD)
const l1 = await s.getLatestManga(1);
const l2 = await s.getLatestManga(2);
ok(l1.length > 5, `getLatestManga(1) -> ${l1.length} cards`);
ok(l2.length > 5, `getLatestManga(2) -> ${l2.length} cards`);
const l1ids = new Set(l1.map((m) => m.id));
ok(!l2.some((m) => l1ids.has(m.id)), 'latest page1/page2 disjoint');
ok(
	l1.every((m) => /^\/komik\/[^/]+$/.test(m.id)),
	'latest ids are /komik/<slug>'
);
ok(
	l1.every((m) => m.cover.startsWith('https://s1.cdn-guard.com/komikapk2-cover/')),
	'latest covers absolute s1.cdn-guard.com'
);

// 2. search — /pencarian?q=
const q = 'magic';
const found = await s.searchManga(q);
ok(found.length > 0, `searchManga(${q}) -> ${found.length} cards`);
ok(
	found.some((m) => m.title.toLowerCase().includes(q)),
	`search(${q}) returns a title match`
);
ok((await s.searchManga('zzzznope')).length === 0, 'no-hit search -> empty');
ok(
	found.every((m) => /^\/komik\/[^/]+$/.test(m.id)),
	'search ids are /komik/<slug>'
);
ok(
	found.every((m) => m.cover.startsWith('https://s1.cdn-guard.com/komikapk2-cover/')),
	'search covers absolute s1.cdn-guard.com'
);

// 3. details — JSON-LD + HTML chapter links
const hit = found[0];
const d = await s.getMangaDetails(hit.id);
ok(d.title === hit.title, `details title: ${d.title}`);
ok(
	d.cover.startsWith('https://s1.cdn-guard.com/komikapk2-cover/'),
	`details cover: ${d.cover.slice(0, 60)}`
);
ok(d.description.length > 20, `details desc len: ${d.description.length}`);
ok(d.genres.length > 0, `details genres: ${d.genres.join(', ')}`);
ok(d.chapters.length > 10, `details chapters: ${d.chapters.length}`);
ok(
	d.chapters.every((c) => c.id.startsWith(`${hit.id}/kmapk/`)),
	'chapter ids are <series path>/kmapk/<n>'
);
ok(
	d.chapters.every((c, i, a) => i === 0 || a[i - 1].number >= c.number),
	'chapters sorted desc'
);

// 4. reader pages — HTML <img src="https://s1.cdn-guard.com/komikapk2-chapter/...">
const free = d.chapters[d.chapters.length - 1];
const pages = await s.getChapterPages(free.id);
ok(pages.length > 3, `getChapterPages(${free.id}) -> ${pages.length} pages`);
ok(
	pages.every((p) => p.startsWith('https://s1.cdn-guard.com/komikapk2-chapter/')),
	'page urls absolute s1.cdn-guard.com'
);
ok(
	pages.every((p, i, a) => i === 0 || a[i - 1] !== p),
	'page urls unique'
);
ok(
	pages.every((p) => /image-\d{4}\.webp$/.test(p)),
	'page urls keep image-XXXX.webp pattern'
);

// 5. missing chapter -> empty page list, no throw
const missing = await s.getChapterPages(`${hit.id}/kmapk/999999`);
ok(missing.length === 0, 'missing chapter -> empty page list');

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

/**
 * A chapter link reaches getMangaDetails as the manga id, because the reader keeps whatever
 * the chapter path left after the shared strip. Four sources need the series back from it:
 * komikapk and komikcast carry the series in the chapter path, shinigami only in its API,
 * komikindo in a link on the chapter page. The four do not share a base URL, so each is
 * stubbed by path.
 */
import { KomikapkSource } from '../src/lib/server/sources/impl/KomikapkSource';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';
import { KomikindoSource } from '../src/lib/server/sources/impl/KomikindoSource';
import { ShinigamiSource } from '../src/lib/server/sources/impl/ShinigamiSource';

const calls: string[] = [];
const route = (match: string, body: string, type = 'text/html') => [match, body, type] as const;

const CHAPTER_UUID = '5a47e8ee-4dce-4c41-a1b3-17fb7ba6eb1a';
const MANGA_UUID = '9408fa2e-5d6b-45c7-ae66-5d6064f95947';

const KOMIKINDO_NAV =
	'<div class="navig"><div class="nextprev">' +
	'<a href="https://komikindo.ch/komik/305039-the-ysorf/"><div class="icol daftarch">Daftar Chapter</div></a>' +
	'<a href="https://komikindo.ch/the-ysorf-chapter-2/" rel="next">Chapter Selanjutnya</a></div></div>';
const API = 'https://api.shinigami.io/v1';
const stubs = [
	route(
		'komikindo.ch/the-ysorf-chapter-1/',
		'<h1 class="entry-title">Komik The YSORF Chapter 1</h1>' + KOMIKINDO_NAV
	),
	route(
		'komikindo.ch/komik/305039-the-ysorf/',
		'<h1 class="entry-title">Komik The YSORF</h1><div id="chapter_list">' +
			'<li><a itemprop="url" href="https://komikindo.ch/the-ysorf-chapter-9/">Chapter 9</a>' +
			'<span class="dt">2 days ago</span></li>' +
			'<li><a itemprop="url" href="https://komikindo.ch/the-ysorf-chapter-8/">Chapter 8</a>' +
			'<span class="dt">1 week ago</span></li></div>'
	),
	route(
		'komikapk.app/komik/abc',
		'<script type="application/ld+json">{"@type":"Book","name":"ABC"}</script>' +
			'<a href="/komik/abc/kmapk/00">Chapter 00</a><a href="/komik/abc/kmapk/52.1">52.1</a>'
	),
	route(
		'komikcast.top/one-piece-chapter-1-bahasa-indonesia',
		'<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[' +
			'{"item":"https://komikcast.top"},{"item":"https://komikcast.top/one-piece"},' +
			'{"item":"https://komikcast.top/one-piece-chapter-1-bahasa-indonesia"}]}</script>'
	),
	route(
		'komikcast.top/one-piece',
		'<script type="application/ld+json">{"@type":"BookSeries","name":"One Piece"}</script>'
	),
	route(
		'komikcast.top/api/v1/series/one-piece/chapters',
		'{"data":[{"slug":"one-piece-chapter-1180-bahasa-indonesia","number":1180,' +
			'"number_label":"Chapter 1180","published_at":"2026-01-01T00:00:00+00:00"}],' +
			'"meta":{"current_page":1,"last_page":1,"total":1}}',
		'application/json'
	),
	route(
		`${API}/chapter/detail/${CHAPTER_UUID}`,
		`{"data":{"chapter_id":"${CHAPTER_UUID}","manga_id":"${MANGA_UUID}"}}`,
		'application/json'
	),
	route(
		`${API}/manga/detail/${MANGA_UUID}`,
		`{"data":{"manga_id":"${MANGA_UUID}","title":"Shinigami Series","status":1}}`,
		'application/json'
	),
	route(
		`${API}/chapter/${MANGA_UUID}/list?limit=1000&sort_by=chapter_number`,
		`{"data":[{"chapter_id":"${CHAPTER_UUID}","chapter_number":188,"release_date":"2026-01-02"}]}`,
		'application/json'
	)
];

const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string | URL) => {
	const u = String(url);
	calls.push(u);
	const hit = stubs.find(([match]) => u.includes(match));
	if (!hit) throw new Error('unexpected request: ' + u);
	return new Response(hit[1], { status: 200, headers: { 'content-type': hit[2] } });
}) as typeof fetch;

// komikapk fetches the series page, not the chapter page.
const kapk = await new KomikapkSource().getMangaDetails('/komik/abc/kmapk/00');
console.assert(calls[0] === 'https://komikapk.app/komik/abc', 'komikapk fetch: ' + calls[0]);
console.assert(kapk.id === '/komik/abc', 'komikapk id: ' + kapk.id);
console.assert(kapk.chapters.length === 2, 'komikapk chapters: ' + kapk.chapters.length);

// komikcast resolves the series through the chapter page breadcrumb, then lists its chapters.
calls.length = 0;
const kc = await new KomikcastSource().getMangaDetails('/one-piece-chapter-1-bahasa-indonesia');
console.assert(kc.id.replace(/\/$/, '') === '/one-piece', 'komikcast id: ' + kc.id);
console.assert(kc.title === 'One Piece', 'komikcast title: ' + kc.title);
console.assert(
	calls.some((u) => u.includes('/api/v1/series/one-piece/chapters')),
	'komikcast chapters call missing: ' + calls.join(' ')
);
console.assert(kc.chapters[0]?.number === 1180, 'komikcast chapter number');
// A series path stays a series path: no breadcrumb fetch.
calls.length = 0;
const kc2 = await new KomikcastSource().getMangaDetails('/one-piece');
console.assert(kc2.id.replace(/\/$/, '') === '/one-piece', 'komikcast series id: ' + kc2.id);
console.assert(
	!calls.some((u) => u.includes('breadcrumb')),
	'komikcast fetched a breadcrumb for a series: ' + calls.join(' ')
);

// shinigami looks the series up through the chapter endpoint.
calls.length = 0;
const sh = await new ShinigamiSource().getMangaDetails(`/chapter/${CHAPTER_UUID}`);
console.assert(sh.title === 'Shinigami Series', 'shinigami title: ' + sh.title);
console.assert(sh.chapters.length === 1, 'shinigami chapters: ' + sh.chapters.length);
console.assert(
	calls[0] === `${API}/chapter/detail/${CHAPTER_UUID}`,
	'shinigami first call: ' + calls[0]
);

// komikindo: the chapter page is not the series, so the navig link decides the id and list.
calls.length = 0;
const ki = await new KomikindoSource().getMangaDetails('/the-ysorf-chapter-1/');
console.assert(ki.id === '/komik/305039-the-ysorf/', 'komikindo id: ' + ki.id);
console.assert(ki.title === 'The YSORF', 'komikindo title: ' + ki.title);
console.assert(ki.chapters.length === 2, 'komikindo chapters: ' + ki.chapters.length);
console.assert(calls.length === 2, 'komikindo fetches: ' + calls.join(' '));

globalThis.fetch = realFetch;
console.log(
	'PASS chapter-to-series: komikapk, komikcast, shinigami resolve the series from a chapter id'
);

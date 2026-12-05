/**
 * Komikkita chapter page: the reader block has the real pages mixed with theme art — the
 * three language flags at the top, a spinner at the end, and resized card thumbnails in the
 * footer below the block. The chapter page is a WordPress post, so the post URL is the
 * chapter slug alone.
 */
import { KomikkitaSource } from '../src/lib/server/sources/impl/KomikkitaSource';

const U = 'https://komikkita.net/wp-content/uploads/2025/12/';
const img = (path: string, w = 720) => `<img width="${w}" height="1024" src="${U}${path}" />`;
const stubs: Record<string, string> = {
	'/komikkita.net/some-series-chapter-7/':
		'<div id="readerarea">' +
		img('jp-27.png', 32) +
		img('kr-27.png', 32) +
		img('cn-27.png', 32) +
		img('9001-1.jpg') +
		img('9001-2.jpg') +
		img('9001-3.jpg') +
		img('Loading-7.gif', 32) +
		'</div>' +
		// Below the block the theme lists other chapters as resized thumbnails.
		`<div class="cards"><img src="https://i1.wp.com/komikkita.net/wp-content/uploads/2026/01/Other.jpg?resize=285,425" />` +
		img('manga_thumbnail-Other-1.jpg') +
		img('Komikkita.png') +
		'<img src="https://komikkita.net/wp-content/themes/mangareader/assets/img/readerarea.svg" /></div>'
};

const calls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string | URL) => {
	const u = String(url);
	calls.push(u);
	const hit = Object.keys(stubs).find((match) => u.includes(match));
	if (!hit) throw new Error('unexpected request: ' + u);
	return new Response(stubs[hit], { status: 200, headers: { 'content-type': 'text/html' } });
}) as typeof fetch;

const source = new KomikkitaSource();
const pages = await source.getChapterPages('/category/89/some-series-chapter-7');
console.assert(
	calls[0] === 'https://komikkita.net/some-series-chapter-7/',
	'post url: ' + calls[0]
);
console.assert(pages.length === 3, 'pages: ' + pages.length + ' ' + pages.join(' '));
console.assert(pages[0] === `${U}9001-1.jpg`, 'first page: ' + pages[0]);
console.assert(pages[2] === `${U}9001-3.jpg`, 'last page: ' + pages[2]);

// A path that is not a category chapter id yields nothing, and fetches nothing.
calls.length = 0;
const none = await source.getChapterPages('/series/some-series');
console.assert(none.length === 0 && calls.length === 0, 'non-chapter id must not fetch');

globalThis.fetch = realFetch;
console.log('PASS komikkita-pages: 3 pages from the reader block, theme art skipped');

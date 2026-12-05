/**
 * Chapter page images must come from the host the site serves them from.
 * Regression: the reader matched only komikcast.top/kc-img, and the site moved
 * its chapter images to img.klikcdn.com, so every chapter read as empty.
 * Stubbed fetch, no network.
 */
import assert from 'node:assert/strict';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';

const page = (src: string) => `<img src="${src}" alt="Page" loading="lazy">`;
const KLIK = 'https://img.klikcdn.com/data-manga/manga_90415f9b8d0fe2da891b58a2dab18f8d/b56ee293/';
// Each chapter image src appears 4 times in the site's HTML, the cover and the
// logo once each, and one page still sits on the older host.
const HTML =
	'<html><body>' +
	page('https://komikcast.top/storage/posters/90415f9b.jpg') +
	page('/assets/logo/Text_Light.png') +
	page(`${KLIK}001_dc5c7986daef50c1e02ab09b442ee34f.jpg`).repeat(4) +
	page(`${KLIK}002_93dd4de5cddba2c733c65f233097f05a.jpg`).repeat(4) +
	page('https://komikcast.top/kc-img/data-manga/old/001.jpg') +
	'</body></html>';

globalThis.fetch = (async () => new Response(HTML, { status: 200 })) as typeof fetch;
const pages = await new KomikcastSource().getChapterPages(
	'/some-series-chapter-1-bahasa-indonesia'
);

assert.equal(pages.length, 3, 'three unique pages: two klikcdn and one kc-img');
assert.equal(
	pages[0],
	`${KLIK}001_dc5c7986daef50c1e02ab09b442ee34f.jpg`,
	'document order, deduped'
);
assert.equal(pages[1], `${KLIK}002_93dd4de5cddba2c733c65f233097f05a.jpg`);
assert.equal(
	pages[2],
	'https://komikcast.top/kc-img/data-manga/old/001.jpg',
	'old host still read'
);
assert.ok(
	pages.every((p) => !/storage\/posters|\/assets\//.test(p)),
	'no cover, no logo'
);
console.log('PASS 8 klikcdn srcs + 1 kc-img + cover + logo -> 3 pages:', pages.length);

/**
 * A dropped connection must be asked again, a 404 must not.
 * Regression: only a 429 was retried, so a bare "fetch failed" (the site drops ~2 of 10
 * sequential calls) left the gallery empty. Stubbed fetch, no network.
 */
import assert from 'node:assert/strict';
import { NhentaiSource } from '../src/lib/server/sources/impl/Nhentai';

const gallery = {
	id: 12,
	media_id: '1',
	title: { english: 'Test Gallery', japanese: '', pretty: '' },
	cover: { path: 'galleries/1/cover.webp', width: 1, height: 1 },
	thumbnail: { path: 'galleries/1/thumb.webp', width: 1, height: 1 },
	scanlator: '',
	upload_date: 1700000000,
	tags: [],
	num_pages: 2,
	num_favorites: 0,
	pages: [
		{
			number: 1,
			path: 'galleries/1/1.webp',
			width: 1,
			height: 1,
			thumbnail: '',
			thumbnail_width: 0,
			thumbnail_height: 0
		},
		{
			number: 2,
			path: 'galleries/1/2.webp',
			width: 1,
			height: 1,
			thumbnail: '',
			thumbnail_width: 0,
			thumbnail_height: 0
		}
	]
};

// 1. Connection dropped once, then the gallery arrives.
{
	let calls = 0;
	globalThis.fetch = (async () => {
		calls++;
		if (calls === 1) throw new TypeError('fetch failed');
		return new Response(JSON.stringify(gallery), { status: 200 });
	}) as typeof fetch;
	const pages = await new NhentaiSource().getChapterPages('/gallery/12');
	assert.equal(calls, 2, 'one retry after the drop');
	assert.equal(pages.length, 2, 'the retry answers the request');
	console.log('PASS dropped connection -> retried, 2 pages, calls', calls);
}

// 2. A 404 is final: one call, empty pages.
{
	let calls = 0;
	globalThis.fetch = (async () => {
		calls++;
		return new Response('nope', { status: 404, statusText: 'Not Found' });
	}) as typeof fetch;
	const pages = await new NhentaiSource().getChapterPages('/gallery/404');
	assert.equal(calls, 1, 'no retry on 404');
	assert.deepEqual(pages, []);
	console.log('PASS 404 -> no retry, calls', calls, 'pages', pages.length);
}

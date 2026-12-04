/**
 * The reader page asks nhentai for a gallery and gets a 429 back, because the site
 * rate-limits the shared Cloudflare egress. The adapter must wait and ask again, and
 * must not retry any other error.
 */
import { NhentaiSource } from '../src/lib/server/sources/impl/Nhentai';

const gallery = {
	id: 703057,
	media_id: '4378219',
	title: { english: 'T', japanese: '', pretty: '' },
	pages: [{ number: 1, path: 'galleries/4378219/1.webp', width: 1, height: 1, thumbnail: '' }],
	num_pages: 1,
	num_favorites: 0,
	upload_date: 0,
	scanlator: null,
	tags: []
};

let calls = 0;
const realFetch = globalThis.fetch;
function stub(statuses: number[]) {
	calls = 0;
	globalThis.fetch = (async () => {
		const s = statuses[Math.min(calls++, statuses.length - 1)];
		if (s !== 200) return new Response('slow down', { status: s, statusText: 'Too Many Requests' });
		return new Response(JSON.stringify(gallery), { status: 200 });
	}) as typeof fetch;
}

let failed = 0;
function check(name: string, ok: boolean, extra = '') {
	console.log(ok ? `PASS ${name}` : `FAIL ${name} ${extra}`);
	if (!ok) failed++;
}

async function main() {
	stub([429, 200, 200]);
	let pages = await new NhentaiSource().getChapterPages('/gallery/703057');
	check('retries past a 429', pages.length === 1, JSON.stringify(pages));
	check('only one retry needed', calls === 2, `calls=${calls}`);

	stub([429, 429, 200, 200]);
	pages = await new NhentaiSource().getChapterPages('/gallery/703057');
	check('a third attempt still counts', pages.length === 1 && calls === 3, `calls=${calls}`);

	stub([429, 429, 429, 200]);
	pages = await new NhentaiSource().getChapterPages('/gallery/703057');
	check('gives up after two waits', pages.length === 0, JSON.stringify(pages));
	check('three attempts at most', calls === 3, `calls=${calls}`);

	stub([500]);
	pages = await new NhentaiSource().getChapterPages('/gallery/703057');
	check('a real error is not retried', pages.length === 0 && calls === 1, `calls=${calls}`);

	globalThis.fetch = realFetch;
	console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
	process.exit(failed ? 1 : 0);
}
main();

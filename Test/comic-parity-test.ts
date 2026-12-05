/**
 * Komikindo and Komikkita chapter data against the sites themselves.
 *
 * Both adapters read a chapter list the site also publishes, so one run shows whether
 * the adapter still sees all of it: komikkita against the site's own WP REST total and
 * its series page, komikindo against the chapter links on the series page. Every list
 * also checks the first image (HTTP 200, and a host the image proxy accepts).
 *
 * Needs the network and takes a minute for a long series (Martial Peak: 39 REST pages).
 * Run:
 *   node_modules/.pnpm/node_modules/.bin/esbuild Test/comic-parity-test.ts --bundle \
 *     --platform=node --format=esm --target=node20 --outfile=/tmp/parity.mjs && node /tmp/parity.mjs
 */
import { readFileSync } from 'node:fs';
import { KomikindoSource } from '../src/lib/server/sources/impl/KomikindoSource';
import { KomikkitaSource } from '../src/lib/server/sources/impl/KomikkitaSource';

const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const KT = 'https://komikkita.net';
const KI = 'https://komikindo.ch';

// The proxy is the only thing that may load an image, so a host it refuses breaks the reader.
const allow = readFileSync('src/routes/api/proxy/+server.ts', 'utf8')
	.match(/const ALLOWED_HOSTS = \[([\s\S]*?)\];/)![1]
	.match(/'([^']+)'/g)!
	.map((s) => s.slice(1, -1));
const allowed = (url: string) => {
	const host = new URL(url).hostname;
	return allow.some((a) => host === a || host.endsWith('.' + a));
};

let fail = 0;
const ok = (cond: boolean, msg: string) => {
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
	if (!cond) fail++;
};
const get = async (url: string) => {
	const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: `${KI}/` } });
	if (!r.ok) throw new Error(`${r.status} ${url}`);
	return r.text();
};
const status = async (url: string) => (await fetch(url, { headers: { 'User-Agent': UA } })).status;

const kt = new KomikkitaSource();
// One series at the 40-page REST cap, one short series.
for (const [id, slug] of [
	['/category/502', 'martial-peak'],
	['/category/1972', 'martial-evolution-the-beast-king-awakens']
]) {
	const d = await kt.getMangaDetails(id);
	const wp = await fetch(`${KT}/wp-json/wp/v2/posts?categories=${id.split('/').pop()}&per_page=1`, {
		headers: { 'User-Agent': UA }
	});
	const total = Number(wp.headers.get('x-wp-total'));
	const seriesPage = new Set(
		[
			...(await get(`${KT}/manga/${slug}/`)).matchAll(
				new RegExp(`href="${KT}/(${slug}-chapter-[^"/]+)/"`, 'g')
			)
		].map((m) => m[1])
	);
	const mine = d.chapters.map((c) => c.id.split('/').pop()!);
	ok(mine.length === total, `komikkita ${slug}: ${mine.length} chapters = wp total ${total}`);
	ok(
		mine.length === seriesPage.size && mine.every((s) => seriesPage.has(s)),
		`komikkita ${slug}: same chapter links as the series page (${seriesPage.size})`
	);
	ok(
		(await status(d.cover)) === 200 && allowed(d.cover),
		`komikkita ${slug}: cover 200 ${new URL(d.cover).hostname}`
	);
	const slug1 = d.chapters[0].id.split('/').pop()!;
	const pages = await kt.getChapterPages(d.chapters[0].id);
	const site = new Set(
		[
			...(await get(`${KT}/${slug1}/`)).matchAll(/https:\/\/komikkita1\.b-cdn\.net\/[^"'\s>]+/g)
		].map((m) => m[0])
	);
	ok(
		pages.length === site.size && pages.every((p) => site.has(p)),
		`komikkita ${slug1}: ${pages.length} pages = site ${site.size}`
	);
	ok(pages.every(allowed), `komikkita ${slug1}: every page host is allowed`);
	ok(
		(await status(pages[0])) === 200,
		`komikkita ${slug1}: first page 200 ${pages[0].slice(8, 60)}`
	);
}

const ki = new KomikindoSource();
for (const q of ['one piece', 'kimetsu no yaiba']) {
	// The search also returns spin-offs, so take the hit whose title is the whole query.
	const hits = (await ki.searchManga(q)).filter((m) => m.title.toLowerCase() === q);
	ok(hits.length > 0, `komikindo search("${q}") finds the series itself (${hits.length} hit)`);
	const d = await ki.getMangaDetails(hits[0].id);
	const site = new Set(
		[
			...(await get(`${KI}${d.id}`)).matchAll(
				/href="https:\/\/komikindo\.ch(\/[^"]*-chapter-[^"]*\/)"/g
			)
		].map((m) => m[1])
	);
	const mine = d.chapters.map((c) => c.id);
	ok(
		mine.length === site.size && mine.every((c) => site.has(c)),
		`komikindo ${d.title}: ${mine.length} chapters = ${site.size} links on the series page`
	);
	ok((await status(d.cover)) === 200 && allowed(d.cover), `komikindo ${d.title}: cover 200`);
	const chapterId = d.chapters[0].id;
	const pages = await ki.getChapterPages(chapterId);
	const images = new Set(
		[...(await get(`${KI}${chapterId}`)).matchAll(/<img\b[^>]*>/gi)]
			.map((m) => m[0].match(/(?:^|\s)src="([^"]*\/media\/[^"]*)"/i)?.[1].replace(/&#0?38;/g, '&'))
			.filter(Boolean) as string[]
	);
	ok(
		pages.length === images.size && pages.every((p) => images.has(p)),
		`komikindo ${chapterId}: ${pages.length} pages = site ${images.size}`
	);
	ok(pages.every(allowed), `komikindo ${chapterId}: every page host is allowed`);
	ok((await status(pages[0])) === 200, `komikindo ${chapterId}: first page 200`);
}

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exitCode = fail === 0 ? 0 : 1;

/**
 * Regression test for the four focus adapters (vortex, omega, weebcentral, komikindo).
 * Runs against the live sites, so a failure can also mean the site changed shape:
 * check the raw page before assuming the adapter broke.
 */
import assert from 'node:assert/strict';
import { getSource } from '../src/lib/server/sources';

// Raw markup must never reach the UI: tags, entities, escapes, undefined/null.
const LEAK =
	/\\(?:[sSdDwWb]|\/|u00|n|t)|<[a-z/!][^>]{0,80}>|&(?:[a-z]{2,8}|#\d{2,5});|\bu(?:0026|003c)|\bundefined\b|\bnull\b/;

const vortex = getSource('vortex');
const omega = getSource('omega');
const weebcentral = getSource('weebcentral');
const komikindo = getSource('komikindo');

// 1. Weebcentral: manhwa rows are labelled "Episode N"; the number must not stay 0.
{
	const d = await weebcentral.getMangaDetails(
		'/series/01M05RNVCFRHG42PX4KSJYSM08/tomb-raider-king-end-line'
	);
	assert.ok(d.chapters.length > 20, `weebcentral chapters=${d.chapters.length}`);
	const zero = d.chapters.filter((c) => !c.number);
	assert.equal(zero.length, 0, `weebcentral zero numbers=${zero.length}`);
	assert.equal(
		new Set(d.chapters.map((c) => c.id)).size,
		d.chapters.length,
		'weebcentral chapter ids must be unique'
	);
	assert.ok(
		d.chapters.every((c) => !Number.isNaN(Date.parse(c.date))),
		'weebcentral dates must parse'
	);
	console.log(
		`weebcentral ok: n=${d.chapters.length} first=${d.chapters[0].title}/${d.chapters[0].number}`
	);
	// A bad series path answers with the site's "400" page and status 200.
	await assert.rejects(
		weebcentral.getMangaDetails('/series/zzzzzzzzzzzzzzzzzzzzzzzzzz/nope'),
		/error page/,
		'weebcentral must not render an error page as a manga'
	);
}

// 2. Omega: the search box param is `query_string`; `query` returns the newest series.
{
	const a = await omega.searchManga('vampire');
	const b = await omega.searchManga('quest');
	const none = await omega.searchManga('zzzzqqqqxxyy');
	const ids = (m: { id: string }[]) => m.map((x) => x.id).join(',');
	assert.ok(a.length > 0, 'omega search must find a known title');
	assert.notEqual(ids(a), ids(b), 'omega search must depend on the query');
	assert.equal(none.length, 0, `omega search for garbage=${none.length}`);
	console.log(`omega ok: vampire=${a.length} quest=${b.length} garbage=0`);
}

// 3. Komikindo: the CDN also serves `/data/<series>/<chapter>/...`; those chapters
//    used to come back empty because only `/media/` was kept.
{
	// The series slug is truncated on the site ("restauran") while its chapter URLs are not.
	const ch43 = (
		await komikindo.getMangaDetails('/komik/the-demon-slayers-restauran/')
	).chapters.find((c) => c.number === 43);
	assert.ok(ch43, 'komikindo must list chapter 43');
	// A bare fetch gets a 404 from this site, so send the same UA the adapter sends.
	const html = await (
		await fetch(`${komikindo.baseUrl}${ch43.id}`, {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'
			}
		})
	).text();
	const at = html.indexOf('chimg-auh');
	assert.ok(at > 0, 'komikindo chapter page must have the reader container');
	const site = [...html.slice(at).matchAll(/<img\b[^>]*>/g)]
		.map((m) => (m[0].match(/src="([^"]+)"/) || [])[1])
		.filter((u) => u && /\/(?:media|data)\//.test(u)).length;
	const pages = await komikindo.getChapterPages(ch43.id);
	assert.ok(site > 10, `komikindo site pages=${site}`);
	assert.equal(pages.length, site, 'komikindo page count must match the site');
	assert.equal(new Set(pages).size, pages.length, 'komikindo pages must be unique');
	console.log(`komikindo ok: pages=${pages.length} == site`);
}

// 4. Vortex: decimal chapters and exact dates survive; titles carry no artifacts.
{
	const d = await vortex.getMangaDetails('/series/a-rogue-guard-in-a-medieval-fantasy-pglwl7vt');
	const dec = d.chapters.filter((c) => !Number.isInteger(c.number));
	assert.ok(dec.length > 0, 'vortex must keep decimal chapter numbers');
	assert.ok(
		d.chapters.every((c) => !Number.isNaN(Date.parse(c.date))),
		'vortex dates must parse'
	);
	assert.deepEqual(
		d.chapters.filter((c) => LEAK.test(c.title) || LEAK.test(c.date)).map((c) => c.title),
		[],
		'vortex chapter titles must be clean'
	);
	console.log(`vortex ok: n=${d.chapters.length} decimal=${dec[0].number} dates=parsed`);
}

console.log('\nPASS');

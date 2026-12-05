/**
 * Audit every registered source for parsing breakage.
 *
 * Checks: leaks of regex/HTML/entity artifacts in text fields, covers and page
 * URLs that are not usable URLs, empty or duplicated chapter lists, chapter
 * numbering that stops early, and undated chapters.
 *
 * Direct fetch first; a failed or non-OK response retries through the relay
 * Worker, because this host is blocked by some sites.
 */
import { getAllSources } from '../src/lib/server/sources';
import { ago } from '../src/lib/server/chapter-date';

const RELAY = 'https://cloudflare-relay.fanaapi425.workers.dev';
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init: any = {}) => {
	const url = typeof input === 'string' ? input : input.url;
	let direct = '';
	try {
		const res = await realFetch(input, { ...init, signal: AbortSignal.timeout(45000) });
		if (res.ok) return res;
		direct = String(res.status);
	} catch (e) {
		direct = (e as Error).name;
	}
	// The relay drops or mangles query parameters, so a query it carries can fail
	// where the direct call would not: report both sides.
	console.error(`  [relay] direct=${direct} ${url}`);
	const viaRelay = await realFetch(RELAY, {
		method: 'GET',
		headers: { ...(init.headers || {}), 'x-relay-target': url },
		signal: AbortSignal.timeout(30000)
	});
	if (!viaRelay.ok) throw new Error(`${url} failed: direct=${direct}, relay=${viaRelay.status}`);
	return viaRelay;
}) as typeof fetch;

const LEAK =
	/\\(?:[sSdDwWb]|\/|u00|n|t)|<[a-z/!][^>]{0,80}>|&(?:[a-z]{2,8}|#\d{2,5});|\bu(?:0026|003c)|\bundefined\b|\bnull\b/;
const QUERY: Record<string, string> = {
	asura: 'solo',
	elftoon: 'solo',
	komiku: 'solo',
	komikindo: 'solo',
	komikkita: 'martial',
	mangadex: 'solo',
	mgeko: 'solo',
	vortex: 'solo',
	omega: 'milf',
	komikapk: 'magic',
	komikcast: 'isekai',
	shinigami: 'demonic',
	nhentai: 'vanilla',
	weebcentral: 'solo'
};

const bad: string[] = [];
const warn: string[] = [];
function leak(where: string, value: unknown) {
	const s = String(value ?? '');
	if (!s) return;
	if (LEAK.test(s)) bad.push(`LEAK ${where}: ${JSON.stringify(s.slice(0, 120))}`);
}
function url(where: string, value: unknown) {
	const s = String(value ?? '');
	if (!s) return bad.push(`EMPTY-URL ${where}`);
	if (!/^https?:\/\/[^\s"'\\]+$/.test(s)) bad.push(`BAD-URL ${where}: ${s.slice(0, 120)}`);
}

async function audit(id: string, source: any) {
	const t0 = Date.now();
	const line: string[] = [];
	try {
		const latest = (await source.getLatestManga(1)) || [];
		line.push(`latest=${latest.length}`);
		if (!latest.length) bad.push(`${id}: latest returned 0`);
		const page2 = (await source.getLatestManga(2)) || [];
		line.push(`p2=${page2.length}`);
		if (latest.length && page2.length && latest[0].id === page2[0].id)
			bad.push(`${id}: page 2 repeats page 1`);
		let coverless = 0;
		for (const m of latest.slice(0, 8)) {
			leak(`${id} latest.title`, m.title);
			if (m.cover) url(`${id} latest.cover`, m.cover);
			else coverless++;
			if (!m.title) bad.push(`${id}: empty title`);
		}
		if (coverless) line.push(`no-cover=${coverless}/8`);

		const found = (await source.searchManga(QUERY[id] || 'solo')) || [];
		line.push(`search=${found.length}`);
		if (!found.length) warn.push(`${id}: search "${QUERY[id]}" returned 0`);
		for (const m of found.slice(0, 5)) leak(`${id} search.title`, m.title);

		const pick = latest[0] || found[0];
		if (!pick) return line.join(' ');
		const det = await source.getMangaDetails(pick.id);
		const chapters = det.chapters || [];
		line.push(`chapters=${chapters.length}`);
		leak(`${id} details.title`, det.title);
		leak(`${id} details.description`, det.description);
		url(`${id} details.cover`, det.cover);
		for (const a of det.authors || []) leak(`${id} details.author`, a);
		for (const g of det.genres || []) leak(`${id} details.genre`, g);
		if (!det.title) bad.push(`${id}: details title empty`);
		if (!chapters.length) bad.push(`${id}: 0 chapters for ${pick.id}`);
		const ids = new Set<string>();
		for (const c of chapters) {
			if (ids.has(c.id)) bad.push(`${id}: duplicate chapter id ${c.id}`);
			ids.add(c.id);
			leak(`${id} chapter.title`, c.title);
			if (!Number.isFinite(c.number)) bad.push(`${id}: chapter number not a number: ${c.number}`);
			// A source may print a relative label ("17 hours ago"); ago() passes text it cannot
			// read straight through, so an unchanged label is the only real parse failure.
			if (c.date && ago(c.date) === c.date) warn.push(`${id}: unparsed-date ${c.date}`);
			if (!c.date) warn.push(`${id}: chapter without date`);
		}
		const numbers = chapters.map((c) => c.number).filter((n) => n > 0);
		const max = numbers.length ? Math.max(...numbers) : 0;
		if (max > chapters.length * 1.5 + 5)
			warn.push(`${id}: highest chapter ${max} but only ${chapters.length} listed`);
		if (chapters.length > 1 && chapters[0].number && chapters[chapters.length - 1].number) {
			const desc = chapters[0].number > chapters[chapters.length - 1].number;
			if (!desc) warn.push(`${id}: chapters not sorted newest first`);
		}

		const chapter = chapters[chapters.length - 1];
		if (!chapter) {
			bad.push(`${id}: 0 chapters for ${pick.id}`);
			line.push(`ms=${Date.now() - t0}`);
			console.log(`${id.padEnd(12)} ${line.join(' ')}`);
			return;
		}
		const pages = (await source.getChapterPages(chapter.id)) || [];
		line.push(`pages=${pages.length}`);
		if (!pages.length) bad.push(`${id}: 0 pages for ${chapter.id}`);
		const seen = new Set<string>();
		pages.forEach((p, i) => {
			url(`${id} page[${i}]`, p);
			if (seen.has(p)) bad.push(`${id}: duplicate page url ${p.slice(0, 80)}`);
			seen.add(p);
		});
		line.push(`ms=${Date.now() - t0}`);
	} catch (e) {
		bad.push(`${id}: threw ${(e as Error).message}`);
		line.push('THREW');
	}
	console.log(`${id.padEnd(12)} ${line.join(' ')}`);
}

for (const source of getAllSources()) await audit(source.id, source);
console.log('\n--- WARN ---');
for (const w of warn) console.log(w);
console.log('\n--- BAD ---');
for (const b of bad) console.log(b);
console.log(`\nwarn=${warn.length} bad=${bad.length}`);

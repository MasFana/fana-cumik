/**
 * Reader parity for the four focus sources: does the adapter report exactly the pages the
 * site serves? The site is read with plain regex here, never through adapter helpers, and
 * chapter ids come from the adapter's own chapter list (first, middle, last).
 */
import { getAllSources } from '../src/lib/server/sources';

const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

const get = async (url: string) => {
	const r = await fetch(url, {
		headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8', Referer: new URL(url).origin },
		signal: AbortSignal.timeout(40000)
	});
	return r.text();
};

/** How this test counts the pages the site page itself carries. */
const siteCount: Record<string, (html: string) => { pages: number; locked?: boolean }> = {
	asura: (h) => ({ pages: (h.match(/data-page="\d+"/g) || []).length }),
	elftoon: (h) => {
		const pages = (h.match(/imageUrl\\*":\\*"(?:\/uploads\/|https)/g) || []).length;
		return { pages, locked: pages === 0 };
	},
	komiku: (h) => {
		const at = h.search(/id="Baca_Komik"/i);
		const region = at < 0 ? '' : h.slice(at, at + 400000);
		const end = region.search(/<\/section>/i);
		const box = end < 0 ? region : region.slice(0, end);
		return { pages: (box.match(/<img\b[^>]*id="\d+"[^>]*>/gi) || []).length };
	},
	mgeko: (h) => ({
		pages: (h.match(/<img\b[^>]*class="mgr-page"[^>]*>/gi) || []).filter((t) => !/credits/.test(t))
			.length
	})
};

const readUrl: Record<string, (id: string) => string> = {
	asura: (id) => `https://asurascans.com${id}`,
	elftoon: (id) => `https://elftoon.net${id}`,
	komiku: (id) => `https://komiku.org/${id.split('/').pop()}/`,
	mgeko: (id) => `https://www.mgeko.cc${id}/`
};

/** [source id, series id] */
const SERIES: [string, string][] = [
	['asura', '/comics/unrivaled-spear-demon-ce13e3a9'],
	['elftoon', '/series/comic/my-enemies-became-my-companions'],
	['komiku', '/manga/looking-for-a-top-tier-combat-coach'],
	['mgeko', '/manga/absolute-dominion']
];

const only = process.argv.slice(2);
let fail = 0;
const ok = (cond: boolean, msg: string) => {
	// Locked chapters are skipped by the caller, never counted as a pass or a failure.
	if (!cond) fail++;
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
};

for (const [id, seriesId] of SERIES) {
	if (only.length && !only.includes(id)) continue;
	const adapter = getAllSources().find((s) => s.id === id)!;
	const details = await adapter.getMangaDetails(seriesId);
	const picks =
		details.chapters.length < 3
			? details.chapters
			: [details.chapters[details.chapters.length - 1], details.chapters[1], details.chapters[0]];
	for (const chapter of picks) {
		const { pages: truth, locked } = siteCount[id](await get(readUrl[id](chapter.id)));
		const mine = await adapter.getChapterPages(chapter.id).catch((e: Error) => {
			ok(false, `${id} ${chapter.id} adapter failed: ${e.message}`);
			return [] as string[];
		});
		if (locked) {
			// The site redacts every image; an empty list is the honest answer, a crash is not.
			ok(mine.length === 0, `${id} ${chapter.id} locked on site, adapter pages=${mine.length}`);
			continue;
		}
		const dup = mine.length - new Set(mine).size;
		ok(
			truth === mine.length && dup === 0 && mine.every((u) => /^https:\/\//.test(u)),
			`${id} ${chapter.id} pages=${mine.length} site=${truth} dup=${dup} absolute=${mine.every((u) => /^https:\/\//.test(u))}`
		);
		// No site chrome may be served as a page: Komiku puts its banner and adverts inside the reader.
		ok(
			!mine.some((u) => /\/asset\/img\//.test(u)),
			`${id} ${chapter.id} no site banner/advert among pages`
		);
	}
}
console.log(fail === 0 ? 'ALL PASS' : `FAILURES ${fail}`);
process.exitCode = fail === 0 ? 0 : 1;

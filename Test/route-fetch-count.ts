/**
 * Counts upstream fetches per route render, by patching global fetch before the adapters run.
 * Mirrors what src/routes/manga/.../+page.server.ts and src/routes/read/.../+page.server.ts call.
 *
 * Run:
 *   node_modules/.pnpm/node_modules/.bin/esbuild Test/route-fetch-count.ts --bundle \
 *     --platform=node --format=esm --target=node20 --outfile=/tmp/route-fetch-count.mjs --log-level=error
 *   node /tmp/route-fetch-count.mjs
 */
import { getSource } from '../src/lib/server/sources';

const calls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: any, init?: any) => {
	calls.push(String(typeof input === 'string' ? input : input?.url));
	return realFetch(input, init);
}) as typeof fetch;

function took(): string[] {
	const seen = calls.splice(0, calls.length);
	return seen;
}

function report(label: string, urls: string[]) {
	const counts = new Map<string, number>();
	for (const u of urls) counts.set(u, (counts.get(u) ?? 0) + 1);
	const dupes = [...counts.entries()].filter(([, n]) => n > 1);
	console.log(`\n${label}`);
	console.log(`  fetches = ${urls.length}  distinct = ${counts.size}`);
	if (dupes.length) console.log(`  DUPLICATE (sequential, not deduped): ${JSON.stringify(dupes)}`);
	for (const u of counts.keys()) console.log(`    ${u.slice(0, 110)}`);
}

// /manga/[source]/[...id] renders one adapter.getMangaDetails() call.
const details: Array<[string, string, string]> = [
	['komikkita', '/category/89', 'komikkita 497 ch'],
	['komikindo', '/komik/magic-emperor/', 'komikindo 954 ch'],
	['weebcentral', '/series/01J76XY8VA1NX2HNF34GX1YWQN/Shinya-Shokudou', 'weebcentral']
];

// /read/[source]/[...id] renders getChapterPages + getMangaDetails in Promise.all.
const readers: Array<[string, string, string]> = [
	['komikkita', '/category/89/rebirth-of-the-ultimate-master-chapter-500', 'komikkita read'],
	['komikindo', '/magic-emperor-chapter-944/', 'komikindo read']
];

for (const [source, id, label] of details) {
	calls.length = 0;
	try {
		const manga = await getSource(source).getMangaDetails(id);
		report(`manga ${label} (${source}${id}) chapters=${manga.chapters?.length ?? 0}`, took());
	} catch (e) {
		report(`manga ${label} FAILED: ${(e as Error).message}`, took());
	}
}

for (const [source, id, label] of readers) {
	calls.length = 0;
	const adapter = getSource(source);
	const mangaId = id.replace(/^([\s\S]*)\/(?:chapter|ch|episode|ep)s?[-/_][\s\S]*$/i, '$1') || id;
	try {
		const [pages, details_] = await Promise.all([
			adapter.getChapterPages(id),
			adapter.getMangaDetails(mangaId).catch(() => null)
		]);
		report(
			`read ${label} (${source}${id}) pages=${pages.length} chapters=${details_?.chapters?.length ?? 0}`,
			took()
		);
	} catch (e) {
		report(`read ${label} FAILED: ${(e as Error).message}`, took());
	}
}

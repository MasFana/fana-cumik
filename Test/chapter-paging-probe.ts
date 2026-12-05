/**
 * Chapter-list efficiency probe: calls one adapter's getMangaDetails with the real network
 * and prints chapters, requests, bytes and seconds, so a paging change can be measured.
 * Usage: node /tmp/chapter-paging-probe.mjs <adapter> <mangaId> [--pages]
 */
import { AsuraSource } from '../src/lib/server/sources/impl/Asura';
import { ElftoonSource } from '../src/lib/server/sources/impl/Elftoon';
import { KomikuSource } from '../src/lib/server/sources/impl/Komiku';
import { KomikapkSource } from '../src/lib/server/sources/impl/KomikapkSource';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';
import { KomikindoSource } from '../src/lib/server/sources/impl/KomikindoSource';
import { MangadexSource } from '../src/lib/server/sources/impl/Mangadex';
import { MgekoSource } from '../src/lib/server/sources/impl/Mgeko';
import { NhentaiSource } from '../src/lib/server/sources/impl/Nhentai';
import { OmegaSource } from '../src/lib/server/sources/impl/Omega';
import { ShinigamiSource } from '../src/lib/server/sources/impl/ShinigamiSource';
import { VortexSource } from '../src/lib/server/sources/impl/Vortex';
import { WeebcentralSource } from '../src/lib/server/sources/impl/Weebcentral';
import { BaseSource } from '../src/lib/server/sources/BaseSource';
import type { IMangaSource } from '../src/lib/server/sources/types';

const ADAPTERS: Record<string, new () => IMangaSource> = {
	asura: AsuraSource,
	elftoon: ElftoonSource,
	komiku: KomikuSource,
	komikapk: KomikapkSource,
	komikcast: KomikcastSource,
	komikindo: KomikindoSource,
	mangadex: MangadexSource,
	mgeko: MgekoSource,
	nhentai: NhentaiSource,
	omega: OmegaSource,
	shinigami: ShinigamiSource,
	vortex: VortexSource,
	weebcentral: WeebcentralSource
};

const [, , name, mangaId, mode] = process.argv;
const Adapter = ADAPTERS[name];
if (!Adapter || !mangaId)
	throw new Error(`usage: <${Object.keys(ADAPTERS).join('|')}> <mangaId> [pages]`);

const calls: { url: string; bytes: number; ms: number }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	const at = Date.now();
	const res = (await realFetch(input as RequestInfo, init)) as Response;
	const body = await res.clone().arrayBuffer();
	// A 429/5xx still counts: the retry ladder must appear in the numbers.
	calls.push({ url, bytes: body.byteLength, ms: Date.now() - at });
	return res;
}) as typeof fetch;

const adapter = new Adapter();
const started = Date.now();
const details = mode === 'pages' ? null : await adapter.getMangaDetails(mangaId);
const pages = mode === 'pages' ? await adapter.getChapterPages(mangaId) : null;
const seconds = (Date.now() - started) / 1000;

const chapters = details?.chapters ?? [];
const ids = new Set(chapters.map((c) => c.id));
const numbers = chapters.map((c) => c.number);
const sorted = numbers.every((n, i) => i === 0 || numbers[i - 1] >= n);
console.log(
	JSON.stringify(
		{
			adapter: name,
			id: mangaId,
			chapters: chapters.length,
			unique: ids.size,
			sortedDesc: sorted,
			oldest: numbers.at(-1),
			newest: numbers[0],
			pages: pages?.length ?? null,
			requests: calls.length,
			bytes: calls.reduce((n, c) => n + c.bytes, 0),
			seconds: Number(seconds.toFixed(2)),
			// Same-URL calls twice mean the adapter asked twice, not that the site is slow.
			urls: calls.map((c) => `${c.ms}ms ${c.bytes}B ${c.url}`)
		},
		null,
		1
	)
);
// Keep BaseSource in the bundle so its inflight map is the one the adapters use.
void BaseSource;

/**
 * Prints searchManga results for one adapter, to find a long-running series id per source.
 * Usage: node /tmp/source-search-probe.mjs <adapter> <query>
 */
import { AsuraSource } from '../src/lib/server/sources/impl/Asura';
import { ElftoonSource } from '../src/lib/server/sources/impl/Elftoon';
import { KomikuSource } from '../src/lib/server/sources/impl/Komiku';
import { KomikapkSource } from '../src/lib/server/sources/impl/KomikapkSource';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';
import { KomikindoSource } from '../src/lib/server/sources/impl/KomikindoSource';
import { MangadexSource } from '../src/lib/server/sources/impl/Mangadex';
import { MgekoSource } from '../src/lib/server/sources/impl/Mgeko';
import { OmegaSource } from '../src/lib/server/sources/impl/Omega';
import { VortexSource } from '../src/lib/server/sources/impl/Vortex';
import { WeebcentralSource } from '../src/lib/server/sources/impl/Weebcentral';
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
	omega: OmegaSource,
	vortex: VortexSource,
	weebcentral: WeebcentralSource
};

const [, , name, query] = process.argv;
const Adapter = ADAPTERS[name];
const res = await new Adapter().searchManga(query);
console.log(name, query, '->', res.length);
for (const m of res.slice(0, 8)) console.log(JSON.stringify({ id: m.id, title: m.title }));

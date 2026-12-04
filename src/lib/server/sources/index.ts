/**
 * Source Registry - Central factory for all manga source adapters.
 *
 * To add a new source:
 * 1. Create a new adapter in ./impl/ that extends BaseSource
 * 2. Import and register it in the `sources` record below
 */

import { AsuraSource } from './impl/Asura';
import { ElftoonSource } from './impl/Elftoon';
import { KomikuSource } from './impl/Komiku';
import { KomikindoSource } from './impl/KomikindoSource';
import { KomikkitaSource } from './impl/KomikkitaSource';
import { MangadexSource } from './impl/Mangadex';
import { KomikapkSource } from './impl/KomikapkSource';
import { KomikcastSource } from './impl/KomikcastSource';
import { MgekoSource } from './impl/Mgeko';
import { NhentaiSource } from './impl/Nhentai';
import { ShinigamiSource } from './impl/ShinigamiSource';
import { VortexSource } from './impl/Vortex';
import { OmegaSource } from './impl/Omega';
import { WeebcentralSource } from './impl/Weebcentral';
import type { IMangaSource } from './types';

// Registry of all available manga sources
const sources: Record<string, IMangaSource> = {
	asura: new AsuraSource(),
	elftoon: new ElftoonSource(),
	komiku: new KomikuSource(),
	komikindo: new KomikindoSource(),
	komikkita: new KomikkitaSource(),
	mangadex: new MangadexSource(),
	mgeko: new MgekoSource(),
	vortex: new VortexSource(),
	omega: new OmegaSource(),
	komikapk: new KomikapkSource(),
	komikcast: new KomikcastSource(),
	shinigami: new ShinigamiSource(),
	nhentai: new NhentaiSource(),
	weebcentral: new WeebcentralSource()
};

/**
 * Get a specific source adapter by ID.
 * @throws Error if source not found
 */
export function getSource(sourceId: string): IMangaSource {
	const source = sources[sourceId];
	if (!source) {
		throw new Error(
			`Source "${sourceId}" not found. Available sources: ${Object.keys(sources).join(', ')}`
		);
	}
	return source;
}

/**
 * Get all available source adapters.
 */
export function getAllSources(): IMangaSource[] {
	return Object.values(sources);
}

/**
 * Get source metadata for display.
 */
export function getSourceList(): Array<{ id: string; name: string }> {
	return Object.values(sources).map((s) => ({
		id: s.id,
		name: s.name
	}));
}

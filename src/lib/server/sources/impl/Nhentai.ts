import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

interface NhentaiTag {
	id: number;
	type: 'category' | 'language' | 'tag' | 'parody' | 'character' | 'artist' | 'group';
	name: string;
	slug: string;
	url: string;
	count: number;
	description?: string;
	links?: unknown[];
}

interface NhentaiGallerySummary {
	id: number;
	media_id: string;
	english_title: string;
	japanese_title: string;
	thumbnail: string;
	thumbnail_width: number;
	thumbnail_height: number;
	num_pages: number;
	num_favorites: number;
	tag_ids: number[];
	blacklisted: boolean;
	suggestion: string | null;
}

interface NhentaiSearchResponse {
	result: NhentaiGallerySummary[];
}

interface NhentaiGallery {
	id: number;
	media_id: string;
	title: {
		english: string;
		japanese: string;
		pretty: string;
	};
	cover: { path: string; width: number; height: number };
	thumbnail: { path: string; width: number; height: number };
	scanlator: string;
	upload_date: number;
	tags: NhentaiTag[];
	num_pages: number;
	num_favorites: number;
	pages: Array<{
		number: number;
		path: string;
		width: number;
		height: number;
		thumbnail: string;
		thumbnail_width: number;
		thumbnail_height: number;
	}>;
}

/** The gallery and thumbnail hosts, fixed for every gallery (the site's own config API). */
const IMAGE_SERVERS = [
	'https://i1.nhentai.net',
	'https://i2.nhentai.net',
	'https://i3.nhentai.net',
	'https://i4.nhentai.net'
];
const THUMB_SERVERS = [
	'https://t1.nhentai.net',
	'https://t2.nhentai.net',
	'https://t3.nhentai.net',
	'https://t4.nhentai.net'
];

export class NhentaiSource extends BaseSource {
	id = 'nhentai';
	name = 'nhentai';
	baseUrl = 'https://nhentai.net';

	protected override headers: Record<string, string> = {
		'User-Agent':
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
		Accept: 'application/json'
	};

	/**
	 * nhentai throttles by client IP and the Cloudflare egress is shared, so a refused
	 * request is normal: bursts meet 429 after 5 calls, and 2 of 10 sequential calls were
	 * dropped with no reply at all (ECONNRESET). Ask again twice, and hold the answer at
	 * the edge for a few minutes: a gallery does not change, and every cached read is one
	 * request the site never sees.
	 */
	private async api<T>(path: string): Promise<T> {
		const waits = [1500, 5000, 12000];
		const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
		const key = new Request(`${this.baseUrl}${path}`);
		const hit = await cache?.match(key);
		if (hit) return (await hit.json()) as T;
		for (let attempt = 0; ; attempt++) {
			try {
				const data = await this.fetchJson<T>(path);
				if (cache)
					await cache.put(
						key,
						new Response(JSON.stringify(data), {
							headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=600' }
						})
					);
				return data;
			} catch (e) {
				// Only a status the site answered with is final. A dropped connection throws a
				// bare "fetch failed", and 429/5xx ask for the same request again. A drop clears
				// by itself, so it retries at once; a 429 needs the long holds.
				const status = Number(/(?:^|:\s)(\d{3})\s/.exec((e as Error).message)?.[1] ?? 0);
				if (attempt >= waits.length || (status > 0 && status < 500 && status !== 429)) throw e;
				await new Promise((r) => setTimeout(r, status === 0 ? 250 : waits[attempt]));
			}
		}
	}
	/** One request per read page: the host list is fixed, so the config call is not needed. */
	private pickImageServer(id: number): string {
		return IMAGE_SERVERS[((id % 4) + 4) % 4];
	}

	/** Ids reach us as `/gallery/<id>` from links, and bare in tests. */
	private lastSegment(id: string): string {
		return id.split(/[?#]/)[0].split('/').filter(Boolean).pop() || id;
	}

	private pickThumbServer(id: number): string {
		return THUMB_SERVERS[((id % 4) + 4) % 4];
	}

	private async toManga(g: NhentaiGallerySummary): Promise<Manga> {
		const id = String(g.id);
		const title = g.english_title || g.japanese_title || `Gallery ${id}`;
		const thumbServer = this.pickThumbServer(g.id);
		const cover = `${thumbServer}/${g.thumbnail}`;
		return { id: `/gallery/${id}`, title, cover, sourceId: this.id };
	}

	private async toMangaDetails(g: NhentaiGallery): Promise<MangaDetails> {
		const id = String(g.id);
		const title = g.title.english || g.title.japanese || g.title.pretty || `Gallery ${id}`;

		const thumbServer = this.pickThumbServer(g.id);
		const cover = `${thumbServer}/${g.cover.path}`;

		const artistTags = g.tags.filter((t) => t.type === 'artist').map((t) => t.name);
		const genreTags = g.tags
			.filter((t) => t.type === 'tag' || t.type === 'category' || t.type === 'parody')
			.map((t) => t.name);

		const description =
			`${title} (${g.num_pages} pages)` +
			(g.tags.length ? ` — ${g.tags.map((t) => t.name).join(', ')}` : '');

		const chapter: Chapter = {
			id: `/gallery/${id}`,
			title: 'Full Gallery',
			number: 1,
			date: new Date(g.upload_date * 1000).toISOString()
		};

		return {
			id: `/gallery/${id}`,
			sourceId: this.id,
			title,
			cover,
			description,
			authors: artistTags,
			status: 'Completed',
			genres: genreTags,
			chapters: [chapter]
		};
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const perPage = 20;
			const data = await this.api<NhentaiSearchResponse>(
				`/api/v2/galleries?page=${page}&per_page=${perPage}`
			);
			const results = data.result || [];
			return Promise.all(results.map((g) => this.toManga(g)));
		} catch (e) {
			console.error('[nhentai] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const data = await this.api<NhentaiSearchResponse>(
				`/api/v2/search?query=${encodeURIComponent(query)}&page=1`
			);
			const results = data.result || [];
			return Promise.all(results.map((g) => this.toManga(g)));
		} catch (e) {
			console.error('[nhentai] searchManga failed:', e);
			return [];
		}
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		try {
			const data = await this.api<NhentaiGallery>(`/api/v2/galleries/${this.lastSegment(mangaId)}`);
			return this.toMangaDetails(data);
		} catch (e) {
			console.error('[nhentai] getMangaDetails failed:', e);
			return {
				id: mangaId,
				sourceId: this.id,
				title: mangaId,
				cover: '',
				description: '',
				authors: [],
				status: 'Unknown',
				genres: [],
				chapters: []
			};
		}
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		try {
			const data = await this.api<NhentaiGallery>(
				`/api/v2/galleries/${this.lastSegment(chapterId)}`
			);
			const imageServer = this.pickImageServer(data.id);
			return data.pages.map((p) => `${imageServer}/${p.path}`);
		} catch (e) {
			console.error('[nhentai] getChapterPages failed:', e);
			return [];
		}
	}
}

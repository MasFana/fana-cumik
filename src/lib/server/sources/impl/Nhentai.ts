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

interface NhentaiConfig {
	image_servers: string[];
	thumb_servers: string[];
	announcement: string | null;
}

export class NhentaiSource extends BaseSource {
	id = 'nhentai';
	name = 'nhentai';
	baseUrl = 'https://nhentai.net';

	protected override headers: Record<string, string> = {
		'User-Agent':
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
		Accept: 'application/json'
	};

	private config: NhentaiConfig | null = null;

	private async getConfig(): Promise<NhentaiConfig> {
		if (this.config) return this.config;
		try {
			this.config = await this.fetchJson<NhentaiConfig>('/api/v2/config');
			return this.config!;
		} catch (e) {
			console.error('[nhentai] getConfig failed:', e);
			return {
				image_servers: [
					'https://i1.nhentai.net',
					'https://i2.nhentai.net',
					'https://i3.nhentai.net',
					'https://i4.nhentai.net'
				],
				thumb_servers: [
					'https://t1.nhentai.net',
					'https://t2.nhentai.net',
					'https://t3.nhentai.net',
					'https://t4.nhentai.net'
				],
				announcement: null
			};
		}
	}

	private async pickImageServer(id: number): Promise<string> {
		const cfg = await this.getConfig();
		const idx = ((id % 4) + 4) % 4;
		return cfg.image_servers[idx];
	}

	/** Ids reach us as `/gallery/<id>` from links, and bare in tests. */
	private lastSegment(id: string): string {
		return id.split(/[?#]/)[0].split('/').filter(Boolean).pop() || id;
	}

	private async pickThumbServer(id: number): Promise<string> {
		const cfg = await this.getConfig();
		const idx = ((id % 4) + 4) % 4;
		return cfg.thumb_servers[idx];
	}

	private async toManga(g: NhentaiGallerySummary): Promise<Manga> {
		const id = String(g.id);
		const title = g.english_title || g.japanese_title || `Gallery ${id}`;
		const thumbServer = await this.pickThumbServer(g.id);
		const cover = `${thumbServer}/${g.thumbnail}`;
		return { id: `/gallery/${id}`, title, cover, sourceId: this.id };
	}

	private async toMangaDetails(g: NhentaiGallery): Promise<MangaDetails> {
		const id = String(g.id);
		const title = g.title.english || g.title.japanese || g.title.pretty || `Gallery ${id}`;

		const thumbServer = await this.pickThumbServer(g.id);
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
			const data = await this.fetchJson<NhentaiSearchResponse>(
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
			const data = await this.fetchJson<NhentaiSearchResponse>(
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
			const data = await this.fetchJson<NhentaiGallery>(
				`/api/v2/galleries/${this.lastSegment(mangaId)}`
			);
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
			const data = await this.fetchJson<NhentaiGallery>(
				`/api/v2/galleries/${this.lastSegment(chapterId)}`
			);
			const imageServer = await this.pickImageServer(data.id);
			return data.pages.map((p) => `${imageServer}/${p.path}`);
		} catch (e) {
			console.error('[nhentai] getChapterPages failed:', e);
			return [];
		}
	}
}

import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

interface MDRelationship {
	id: string;
	type: string;
	attributes?: Record<string, string>;
}

interface MDAttributes {
	title: Record<string, string>;
	description: Record<string, string>;
	status: string;
	tags: Array<{ attributes: { name: Record<string, string> } }>;
	fileName?: string;
}

interface MDItem {
	id: string;
	attributes: MDAttributes;
	relationships: MDRelationship[];
}

interface MDResponse {
	data: MDItem[];
}

interface MDSingleResponse {
	data: MDItem;
}

interface MDChapterAttributes {
	chapter: string | null;
	title: string | null;
	publishAt: string;
	/** Set on a chapter hosted by the official site: it has no images on MangaDex. */
	externalUrl?: string | null;
	isUnavailable?: boolean;
}

interface MDChapterItem {
	id: string;
	attributes: MDChapterAttributes;
}

interface MDChapterResponse {
	data: MDChapterItem[];
	total?: number;
}

interface MDAtHomeResponse {
	baseUrl: string;
	chapter: {
		hash: string;
		data: string[];
		dataSaver?: string[];
	};
}

export class MangadexSource extends BaseSource {
	id = 'mangadex';
	name = 'MangaDex';
	baseUrl = 'https://api.mangadex.org';

	// MangaDex blocks browser UAs from datacenter IPs and sends a bot challenge page (HTTP 200,
	// HTML); their API policy asks for a UA that identifies the app.
	protected override headers: Record<string, string> = {
		'User-Agent': 'FanaCumik/1.0 (+https://fmo.qzz.io)',
		Accept: 'application/json'
	};

	private normalizeId(id: string): string {
		return id.replace(/^\/+/, '').replace(/^manga\//, '');
	}

	private coverUrl(mangaId: string, rels: MDRelationship[]): string {
		mangaId = this.normalizeId(mangaId);
		const cover = rels.find((r) => r.type === 'cover_art');
		if (!cover?.attributes?.fileName) return '';
		return `https://uploads.mangadex.org/covers/${mangaId}/${cover.attributes.fileName}.256.jpg`;
	}

	private titleStr(attrs: MDAttributes): string {
		return attrs.title['en'] || Object.values(attrs.title)[0] || '';
	}

	private toManga(item: MDItem): Manga {
		return {
			id: `/${item.id}`,
			title: this.titleStr(item.attributes),
			cover: this.coverUrl(item.id, item.relationships),
			sourceId: this.id
		};
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const offset = (page - 1) * 20;
			const url =
				`/manga?limit=20&offset=${offset}&order[updatedAt]=desc` +
				`&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive`;
			const data = await this.fetchJson<MDResponse>(url);
			return (data.data || []).map((item) => this.toManga(item));
		} catch (e) {
			console.error('[MangaDex] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string, page = 1): Promise<Manga[]> {
		try {
			const offset = (page - 1) * 20;
			const url = `/manga?title=${encodeURIComponent(query)}&limit=20&offset=${offset}&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive`;
			const data = await this.fetchJson<MDResponse>(url);
			return (data.data || []).map((item) => this.toManga(item));
		} catch (e) {
			console.error('[MangaDex] searchManga failed:', e);
			return [];
		}
	}

	/**
	 * Chapter list: EN + ID first, every language as the fallback. [] when the feed fails.
	 * The feed caps one page at 100 entries, so a longer series needs the following offsets:
	 * `total` arrives with the first page, and Detective Conan has 1560 entries.
	 */
	private async chapters(mangaId: string): Promise<Chapter[]> {
		const feed = (langs: string, offset: number) =>
			this.fetchJson<MDChapterResponse>(
				`/manga/${mangaId}/feed?${langs}&order[chapter]=desc&limit=100&offset=${offset}` +
					`&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`
			);
		try {
			let langs = 'translatedLanguage[]=en&translatedLanguage[]=id';
			let first = await feed(langs, 0);
			if (!first.data || first.data.length === 0) {
				langs = ''; // No EN/ID upload: every language is the fallback.
				first = await feed(langs, 0);
			}

			const rows = [...(first.data || [])];
			// A Worker allows 50 subrequests per request: 34 feed pages (3400 entries) leave room
			// for the chapter and image calls. Sorted desc, so a cut keeps the newest chapters.
			const maxOffset = Math.min(first.total ?? 0, 3400);
			if ((first.total ?? 0) > maxOffset)
				console.error('[MangaDex] feed truncated at', maxOffset, 'of', first.total);
			const offsets: number[] = [];
			for (let o = 100; o < maxOffset; o += 100) offsets.push(o);
			while (offsets.length) {
				// 6 at a time: 16 pages of Detective Conan in 3 rounds instead of one by one.
				const pages = await Promise.allSettled(offsets.splice(0, 6).map((o) => feed(langs, o)));
				// A failed offset must not throw away the pages that did arrive.
				for (const p of pages) if (p.status === 'fulfilled') rows.push(...(p.value.data || []));
			}

			const chapters: Chapter[] = [];
			const seen = new Set<string>();
			for (const c of rows) {
				// A chapter that lives on the official site (MangaPlus) has no images here, and
				// the reader would open an empty page: 38 of this manga's 39 rows are like that.
				if (c.attributes.externalUrl || c.attributes.isUnavailable) continue;
				const raw = c.attributes.chapter;
				// One chapter uploaded by several groups is still one row in the list.
				if (raw && seen.has(raw)) continue;
				if (raw) seen.add(raw);
				const num = parseFloat(raw || '0') || 0;
				chapters.push({
					id: `/${mangaId}/chapter/${c.id}`,
					title: c.attributes.title || (raw ? `Chapter ${num}` : 'Oneshot'),
					number: num,
					date: c.attributes.publishAt || ''
				});
			}
			return chapters;
		} catch (e) {
			console.error('[MangaDex] chapters fetch failed:', e);
			return [];
		}
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		mangaId = this.normalizeId(mangaId);
		// The manga record and its chapter feed are independent, so both go out together.
		const url = `/manga/${mangaId}?includes[]=cover_art&includes[]=author`;
		const [data, chapters] = await Promise.all([
			this.fetchJson<MDSingleResponse>(url),
			this.chapters(mangaId)
		]);
		const item = data.data;
		const attrs = item.attributes;

		const authors = item.relationships
			.filter((r) => r.type === 'author')
			.map((r) => r.attributes?.name || '')
			.filter(Boolean);

		const genres = (attrs.tags || []).map((t) => t.attributes?.name?.['en'] || '').filter(Boolean);

		const description =
			attrs.description?.['en'] || Object.values(attrs.description || {})[0] || '';

		return {
			id: `/${mangaId}`,
			sourceId: this.id,
			title: this.titleStr(attrs),
			cover: this.coverUrl(mangaId, item.relationships),
			description,
			authors,
			status: attrs.status || 'ongoing',
			genres,
			chapters
		};
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		const id = this.normalizeId(chapterId).split('/').filter(Boolean).at(-1) || '';
		const data = await this.fetchJson<MDAtHomeResponse>(`/at-home/server/${id}?forcePort443=true`);
		const { baseUrl, chapter } = data;
		const files: string[] =
			chapter.data && chapter.data.length > 0 ? chapter.data : chapter.dataSaver || [];
		const folder = chapter.data && chapter.data.length > 0 ? 'data' : 'data-saver';
		return files.map((fn: string) => `${baseUrl}/${folder}/${chapter.hash}/${fn}`);
	}
}

import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

interface ShinigamiTaxonomy {
	name: string;
	slug: string;
}

interface ShinigamiManga {
	manga_id: string;
	title: string;
	description?: string;
	status?: number;
	cover_image_url?: string;
	cover_portrait_url?: string;
	taxonomy?: Record<string, ShinigamiTaxonomy[]>;
}

interface ShinigamiList {
	data?: ShinigamiManga[];
}

interface ShinigamiChapter {
	chapter_id: string;
	chapter_number: number;
	chapter_title?: string;
	release_date?: string;
}

interface ShinigamiChapterList {
	meta?: { has_next?: boolean; next_cursor?: string };
	data?: ShinigamiChapter[];
}

interface ShinigamiChapterDetail {
	data?: {
		base_url?: string;
		base_url_low?: string;
		chapter?: { path?: string; data?: string[] };
	};
}

/**
 * Shinigami Adapter (shinigami.io)
 * Public read-only JSON API, no auth and no HTML anywhere: every field comes from
 * api.shinigami.io, so this adapter never needs the regex readers in BaseSource.
 * - Listing and search: `/manga/list` (offset paging). Without `sort=latest` the
 *   endpoint answers by rank, which is not an update order.
 * - Chapters: `/chapter/{manga_id}/list` pages with `meta.next_cursor`.
 * - Page images: `/chapter/detail/{chapter_id}` gives `base_url` + `chapter.path` +
 *   each name in `chapter.data`.
 * mangaId and chapterId are the API's own UUIDs.
 */
export class ShinigamiSource extends BaseSource {
	id = 'shinigami';
	name = 'Shinigami';
	baseUrl = 'https://api.shinigami.io/v1';

	/** Numeric codes the API returns; an unknown code falls back to Ongoing. */
	private static readonly STATUS: Record<number, string> = {
		1: 'Ongoing',
		2: 'Completed',
		3: 'Hiatus'
	};

	private static readonly PAGE_SIZE = 24;

	private static readonly CHAPTER_PAGE_LIMIT = 1000;

	/** The listing and search share one item shape, so they share one mapper. */
	private toManga(item: ShinigamiManga): Manga {
		return {
			id: `/manga/${item.manga_id}`,
			title: item.title,
			cover: item.cover_portrait_url || item.cover_image_url || '',
			sourceId: this.id
		};
	}

	/** Callers may hand back `/manga/<uuid>` or the bare UUID. */
	private lastSegment(id: string): string {
		return id.split(/[?#]/)[0].split('/').filter(Boolean).pop() || id;
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const offset = (Number.isFinite(page) && page > 1 ? Math.floor(page) : 1) - 1;
			const data = await this.fetchJson<ShinigamiList>(
				`/manga/list?limit=${ShinigamiSource.PAGE_SIZE}&offset=${offset * ShinigamiSource.PAGE_SIZE}&sort=latest`
			);
			return (data.data || []).map((item) => this.toManga(item));
		} catch (e) {
			console.error('[Shinigami] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const data = await this.fetchJson<ShinigamiList>(
				`/manga/list?q=${encodeURIComponent(query)}&limit=${ShinigamiSource.PAGE_SIZE}&offset=0`
			);
			return (data.data || []).map((item) => this.toManga(item));
		} catch (e) {
			console.error('[Shinigami] searchManga failed:', e);
			return [];
		}
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		// A chapter link reaches here as the manga id, and a shinigami chapter path carries no
		// series at all, so the chapter endpoint is asked which series it belongs to: the
		// chapter list and the prev/next links both start from the series.
		let id = this.lastSegment(mangaId);
		if (mangaId.startsWith('/chapter/')) {
			const detail = await this.fetchJson<{ data?: { manga_id?: string } }>(
				`/chapter/detail/${id}`
			).catch(() => null);
			id = detail?.data?.manga_id || id;
		}
		const empty: MangaDetails = {
			// The canonical form: history and the series links glue the source onto this id,
			// so a bare UUID would give /manga/shinigami<uuid>.
			id: `/manga/${id}`,
			sourceId: this.id,
			title: id,
			cover: '',
			description: '',
			authors: [],
			status: 'Ongoing',
			genres: [],
			chapters: []
		};

		try {
			const data = await this.fetchJson<{ data?: ShinigamiManga }>(`/manga/detail/${id}`);
			const item = data.data;
			if (!item) return empty;

			const chapters: Chapter[] = [];
			const seen = new Set<string>();
			let cursor = '';
			// 1000 per call, the largest page the API accepts: Martial Peak alone is 3862
			// chapters, and 100 per call used to stop at the guard and lose the rest. The
			// guard still only keeps a runaway cursor from looping forever.
			for (let guard = 0; guard < 20; guard++) {
				const page = await this.fetchJson<ShinigamiChapterList>(
					`/chapter/${id}/list?limit=${ShinigamiSource.CHAPTER_PAGE_LIMIT}&sort_by=chapter_number${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
				);
				for (const ch of page.data || []) {
					if (!ch.chapter_id || seen.has(ch.chapter_id)) continue;
					seen.add(ch.chapter_id);
					chapters.push({
						id: `/chapter/${ch.chapter_id}`,
						title: ch.chapter_title || `Chapter ${ch.chapter_number}`,
						number: ch.chapter_number,
						date: ch.release_date || ''
					});
				}
				if (!page.meta?.has_next || !page.meta.next_cursor) break;
				cursor = page.meta.next_cursor;
			}
			chapters.sort((a, b) => b.number - a.number);

			const taxonomy = item.taxonomy || {};
			return {
				...empty,
				title: item.title || id,
				cover: item.cover_portrait_url || item.cover_image_url || '',
				description: BaseSource.text(item.description || ''),
				authors: (taxonomy.Author || []).map((a) => a.name).filter(Boolean),
				status: ShinigamiSource.STATUS[item.status ?? 1] || 'Ongoing',
				genres: (taxonomy.Genre || []).map((g) => g.name).filter(Boolean),
				chapters
			};
		} catch (e) {
			console.error('[Shinigami] getMangaDetails failed:', e);
			return empty;
		}
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		try {
			const data = await this.fetchJson<ShinigamiChapterDetail>(
				`/chapter/detail/${this.lastSegment(chapterId)}`
			);
			const chapter = data.data;
			const base = (chapter?.base_url || chapter?.base_url_low || '').replace(/\/$/, '');
			const path = (chapter?.chapter?.path || '').replace(/^\/*/, '/');
			if (!base || !path) return [];
			return (chapter?.chapter?.data || [])
				.filter((name): name is string => typeof name === 'string' && name.length > 0)
				.map((name) => `${base}${path}${name}`);
		} catch (e) {
			console.error('[Shinigami] getChapterPages failed:', e);
			return [];
		}
	}
}

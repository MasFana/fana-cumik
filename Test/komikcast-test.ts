import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';

const source = new KomikcastSource();

// Get latest manga
console.log('=== Testing getLatestManga(1) ===');
const latest = await source.getLatestManga(1);
console.log('Latest manga count:', latest.length);
console.log(
	'First 5:',
	latest.slice(0, 5).map((m) => ({ id: m.id, title: m.title, cover: m.cover }))
);

// Test search
console.log('\n=== Testing searchManga("isekai") ===');
const search = await source.searchManga('isekai');
console.log('Search results count:', search.length);
console.log(
	'First 5:',
	search.slice(0, 5).map((m) => ({ id: m.id, title: m.title, cover: m.cover }))
);

// Test getting details for the first one
if (latest.length > 0) {
	const manga = latest[0];
	console.log('\n=== Testing getMangaDetails for:', manga.id, '===');
	try {
		const details = await source.getMangaDetails(manga.id);
		console.log('Title:', details.title);
		console.log('Cover:', details.cover);
		console.log('Description:', details.description?.slice(0, 100));
		console.log('Authors:', details.authors);
		console.log('Status:', details.status);
		console.log('Genres:', details.genres);
		console.log('Chapters count:', details.chapters.length);
		console.log(
			'First 5 chapters:',
			details.chapters
				.slice(0, 5)
				.map((c) => ({ id: c.id, number: c.number, title: c.title, date: c.date }))
		);
		console.log(
			'Last 5 chapters:',
			details.chapters
				.slice(-5)
				.map((c) => ({ id: c.id, number: c.number, title: c.title, date: c.date }))
		);

		// Test chapter pages for the last chapter (chapter 1)
		if (details.chapters.length > 0) {
			const chapter1 = details.chapters[details.chapters.length - 1];
			console.log('\n=== Testing getChapterPages for:', chapter1.id, '===');
			const pages = await source.getChapterPages(chapter1.id);
			console.log('Pages count:', pages.length);
			console.log('First 5 pages:', pages.slice(0, 5));
			console.log('Last 5 pages:', pages.slice(-5));

			// Verify first image is accessible
			if (pages.length > 0) {
				console.log('\n=== Verifying first image URL ===');
				console.log('URL:', pages[0]);
				try {
					const resp = await fetch(pages[0], {
						method: 'HEAD',
						signal: AbortSignal.timeout(10000)
					});
					console.log('HEAD status:', resp.status);
				} catch (e) {
					console.log('HEAD failed:', e);
				}
			}
		}
	} catch (e) {
		console.error('Error:', e);
	}
}

// Test another manga with more chapters
if (search.length > 0) {
	const manga = search[0];
	console.log('\n=== Testing getMangaDetails for search result:', manga.id, '===');
	try {
		const details = await source.getMangaDetails(manga.id);
		console.log('Title:', details.title);
		console.log('Chapters count:', details.chapters.length);
		if (details.chapters.length > 0) {
			const chapter1 = details.chapters[details.chapters.length - 1];
			console.log('\n=== Testing getChapterPages for:', chapter1.id, '===');
			const pages = await source.getChapterPages(chapter1.id);
			console.log('Pages count:', pages.length);
		}
	} catch (e) {
		console.error('Error:', e);
	}
}

console.log('\n=== All tests completed ===');

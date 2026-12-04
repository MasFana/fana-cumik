import { ShinigamiSource } from '../src/lib/server/sources/impl/ShinigamiSource';

const source = new ShinigamiSource();

const latest = await source.getLatestManga(1);
console.log('Latest count:', latest.length);
console.log(
	'First 5:',
	latest.slice(0, 5).map((m) => ({ id: m.id, title: m.title, cover: m.cover }))
);

const search = await source.searchManga('demonic');
console.log('\nSearch "demonic" count:', search.length);
console.log(
	'First 3:',
	search.slice(0, 3).map((m) => ({ id: m.id, title: m.title }))
);

const target = search[0] || latest[0];
if (target) {
	console.log('\nDetails for:', target.id, target.title);
	const details = await source.getMangaDetails(target.id);
	console.log('Title:', details.title);
	console.log(
		'Status:',
		details.status,
		'| Authors:',
		details.authors,
		'| Genres:',
		details.genres.slice(0, 5)
	);
	console.log('Description:', details.description.slice(0, 120));
	console.log('Chapters:', details.chapters.length);
	console.log(
		'First 3 chapters:',
		details.chapters.slice(0, 3).map((c) => ({ id: c.id, number: c.number, title: c.title }))
	);

	if (details.chapters.length > 0) {
		const chapter = details.chapters[0];
		console.log('\nPages for:', chapter.id, chapter.title);
		const pages = await source.getChapterPages(chapter.id);
		console.log('Pages count:', pages.length);
		console.log('First 2 pages:', pages.slice(0, 2));
	}
}

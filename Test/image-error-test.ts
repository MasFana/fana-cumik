/** The <img onerror> retry guard in $lib/images: one proxy attempt per element, never a loop. */
import { onImageError, proxyImage } from '../src/lib/images';

let fail = 0;
const ok = (name: string, cond: boolean, extra = '') => {
	if (!cond) fail++;
	console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const img = () =>
	({ dataset: {} as Record<string, string>, src: '' }) as unknown as HTMLImageElement;
const ev = (el: HTMLImageElement) => ({ currentTarget: el }) as unknown as Event;

const el = img();
ok(
	'first failure -> true',
	onImageError(ev(el), 'https://komikcast.top/a.png', 'komikcast') === true
);
ok('src becomes the proxy url', el.src === proxyImage('https://komikcast.top/a.png', 'komikcast'));
ok('proxy url is same-origin', el.src.startsWith('/api/proxy?url='));

const after = el.src;
ok(
	'second failure -> false (no loop)',
	onImageError(ev(el), 'https://komikcast.top/a.png', 'komikcast') === false
);
ok('src untouched on the second failure', el.src === after);

const empty = img();
ok('empty url -> false', onImageError(ev(empty), '', 'komikcast') === false && empty.src === '');
ok(
	'null target -> false',
	onImageError(ev(null as unknown as HTMLImageElement), 'https://x/y.png', 's') === false
);
ok('proxyImage("") -> ""', proxyImage('', 'komikcast') === '');

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

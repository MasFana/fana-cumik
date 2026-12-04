/** The four kinds of chapter date a source prints, and the label each one ends up as. */
import { ago } from '../src/lib/server/chapter-date';

let fail = 0;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0); // 30 Nov 2026, 12:00 UTC
const eq = (raw: string, want: string) => {
	const got = ago(raw, NOW);
	const ok = got === want;
	if (!ok) fail++;
	console.log(`${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(raw)} -> ${JSON.stringify(got)}`);
};
// Text that is already relative, English and Indonesian.
eq('23 minutes', '23 minutes ago');
eq('6 days, 1 hour', '6 days ago'); // the label prints the largest unit only
eq('7 hours ago', '7 hours ago');
eq('1 day ago', '1 day ago');
eq('1 menit yang lalu', '1 minute ago');
eq('10 bulan yang lalu', '10 months ago');
eq('1 tahun yang lalu', '1 year ago');
// A bare date on the WIB clock.
eq('29/11/2026', '1 day ago');
eq('30/11/2026', 'today');
// A timestamp.
eq('2026-11-30T11:00:00+00:00', '1 hour ago');
// Unreadable text stays as it is.
eq('last week', 'last week');
eq('', '');
eq('Chapter 5', 'Chapter 5');

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

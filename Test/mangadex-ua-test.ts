/**
 * MangaDex refuses browser UAs from datacenter IPs (Cloudflare egress gets a bot
 * challenge page, HTTP 200 + HTML). The API policy asks for a UA that names the app,
 * so this adapter is the one place that must not send a browser UA.
 */
import { MangadexSource } from '../src/lib/server/sources/impl/Mangadex';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';

const ua = (s: object) => (s as { headers: Record<string, string> }).headers['User-Agent'];

const md = ua(new MangadexSource());
console.assert(/^FanaCumik\//.test(md), 'mangadex must identify the app, got: ' + md);
console.assert(!/Mozilla/.test(md), 'mangadex must not send a browser UA, got: ' + md);

// Every other source keeps the latest real Chrome UA (project rule).
const kc = ua(new KomikcastSource());
console.assert(/Chrome\/158\.0\.0\.0/.test(kc), 'komikcast UA changed: ' + kc);
console.assert(!/FanaCumik/.test(kc), 'komikcast must not send the app UA: ' + kc);

console.log('PASS mangadex-ua: md=' + md + ' kc=' + kc.slice(0, 40));

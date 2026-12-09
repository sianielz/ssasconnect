// Shared helpers for SSAS Creative Canvas pages. All user-supplied text is
// inserted with textContent (via h()), never innerHTML.
import { SUPABASE_URL, SUPABASE_ANON_KEY, TIMEZONE } from './config.js';
import { loadI18n } from '../site/i18n.js';
import { mountChrome as siteChrome } from '../site/chrome.js';

export const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const MEDIA = ['painting', 'drawing', 'digital art', 'mixed media', 'photography', 'printmaking', 'sculpture', 'illustration', 'other'];
/** Canvas formats artists can choose; ratio = width / height. */
export const FORMATS = {
  portrait: { label: 'Portrait', note: '3:4', ratio: 3 / 4 },
  tall: { label: 'Tall portrait', note: '2:3', ratio: 2 / 3 },
  landscape: { label: 'Landscape', note: '4:3', ratio: 4 / 3 },
  wide: { label: 'Wide landscape', note: '16:9', ratio: 16 / 9 },
  square: { label: 'Square', note: '1:1', ratio: 1 },
};
export const formatRatio = (f) => (FORMATS[f] || FORMATS.landscape).ratio;
/** The format whose ratio is closest to an image's width / height. */
export const nearestFormat = (r) => Object.entries(FORMATS)
  .sort((a, b) => Math.abs(Math.log(a[1].ratio / r)) - Math.abs(Math.log(b[1].ratio / r)))[0][0];
export const STATUS_LABEL = {
  draft: 'Draft', pending: 'Pending review', approved: 'Approved', rejected: 'Rejected',
  changes_requested: 'Changes requested', unpublished: 'Unpublished',
  scheduled: 'Scheduled', voting_open: 'Voting open', voting_closed: 'Voting closed', results_published: 'Results published',
};

let sb = null;
export async function client() {
  if (!configured) return null;
  if (sb) return sb;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.47.10/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  return sb;
}

import { h, $, clear } from '../site/dom.js';
export { h, $, clear };

export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; }
}

const dtf = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, ...opts });
export const fmtDate = (iso) => dtf({ day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
export const fmtDateTime = (iso) => dtf({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
export const fmtWeek = (startIso, endIso) => `${dtf({ day: 'numeric', month: 'short' }).format(new Date(startIso))} – ${fmtDate(endIso)}`;
/** <input type="datetime-local"> value (in site timezone) → ISO string. */
export function localInputToIso(value) {
  // Interpret the wall-clock value in TIMEZONE by correcting the UTC guess with the zone's offset.
  const guess = new Date(value + 'Z');
  const parts = dtf({ hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(guess);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const asZone = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return new Date(guess.getTime() - (asZone - guess.getTime())).toISOString();
}
export function isoToLocalInput(iso) {
  const parts = dtf({ hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, '0')}:${p.minute}`;
}

export function toast(message, kind = 'info') {
  let box = $('#cc-toasts');
  if (!box) { box = h('div', { id: 'cc-toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: `cc-toast ${kind}`, text: message });
  box.append(t);
  setTimeout(() => t.remove(), kind === 'error' ? 7000 : 4000);
}
export function errMsg(e) {
  const m = (e && (e.message || e.error_description)) || String(e);
  return m.replace(/^(.*?):\s*/, (all, a) => (/error|exception/i.test(a) ? '' : all));
}

export async function session() {
  const c = await client(); if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session;
}
export async function myProfile() {
  const c = await client(); const s = await session(); if (!c || !s) return null;
  const { data } = await c.from('cc_artist_profiles').select('*').eq('id', s.user.id).maybeSingle();
  return data;
}
export async function isAdmin() {
  const c = await client(); const s = await session(); if (!c || !s) return false;
  const { data } = await c.rpc('cc_is_admin');
  return data === true;
}

const urlCache = new Map();
/** Signed URLs for artwork images (private bucket; RLS limits who can obtain them). */
export async function artworkUrls(paths) {
  const c = await client(); const need = [...new Set(paths)].filter((p) => p && !urlCache.has(p));
  if (c && need.length) {
    const { data } = await c.storage.from('cc-artworks').createSignedUrls(need, 3600);
    for (const row of data || []) if (row.signedUrl) urlCache.set(row.path, row.signedUrl);
  }
  return (p) => urlCache.get(p) || '';
}
export async function avatarUrl(path) {
  if (!path) return '';
  const c = await client(); return c.storage.from('cc-avatars').getPublicUrl(path).data.publicUrl;
}

export function setupNotice() {
  return h('div', { class: 'cc-card cc-notice', role: 'status' },
    h('h2', { text: 'Creative Canvas is not connected yet' }),
    h('p', { text: 'This site has no backend configured. The site owner needs to create a Supabase project, run supabase/migrations/0001_creative_canvas.sql, and set the project URL and anon key in dist/cc/config.js.' }),
    h('p', { class: 'cc-muted', text: 'Nothing is shown here until real data exists — no placeholder artworks or numbers are displayed.' }));
}

/** Shared SSAS header/footer (real navigation + Creative Canvas link). */
export async function mountChrome() {
  await loadI18n();
  siteChrome();
  if (document.body.classList.contains('cc-home')) return;
  const here = location.pathname.split('/').pop();
  const link = (href, label) => h('a', { href, 'aria-current': href.split('#')[0] === here ? 'page' : null, text: label });
  document.querySelector('#cc-header')?.after(h('nav', { class: 'cc-subnav', 'aria-label': 'Creative Canvas' },
    link('creative-canvas.html', 'Canvas home'), link('creative-canvas.html#gallery', 'Gallery'), link('creative-canvas.html#vote', 'Vote'),
    link('creative-canvas.html#archive', 'Winners'), link('community.html', 'Community chat'), link('studio.html', 'My studio')));
}

/** Client-side image check + downscale. Server limits (type, 5 MB) still apply. */
export async function prepareImage(file, { maxSide = 2400, maxInput = 15 * 1024 * 1024 } = {}) {
  if (!file) throw new Error('Choose an image first.');
  if (file.size > maxInput) throw new Error('That file is too large. Choose an image under 15 MB.');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (a, b) => String.fromCharCode(...head.slice(a, b));
  const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng = head[0] === 0x89 && ascii(1, 4) === 'PNG';
  const isWebp = ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (!(isJpg || isPng || isWebp)) throw new Error('Only JPEG, PNG or WebP images are accepted.');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('This image could not be read. Try exporting it again.'); }
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)), hgt = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = hgt;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, hgt);   // re-encoding also strips EXIF/location data
  let blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.88));
  let ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.88)); ext = 'jpg'; }
  if (!blob) throw new Error('Could not process this image.');
  if (blob.size > 5 * 1024 * 1024) throw new Error('The processed image is still over 5 MB. Please use a smaller image.');
  return { blob, width: w, height: hgt, ext };
}

export function countdown(el, endIso, onDone) {
  const end = new Date(endIso).getTime();
  const tick = () => {
    const ms = end - Date.now();
    if (ms <= 0) { el.textContent = 'Voting has closed'; clearInterval(t); onDone?.(); return; }
    const d = Math.floor(ms / 864e5), hr = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
    el.textContent = `${d ? d + 'd ' : ''}${hr}h ${m}m ${s}s left`;
  };
  const t = setInterval(tick, 1000); tick();
}

/** Artwork card used by gallery, profiles and voting. */
export function artworkCard(a, url, extra) {
  const href = `artwork.html?id=${encodeURIComponent(a.id)}`;
  return h('article', { class: 'cc-art' },
    h('a', { href, class: 'cc-art-img', 'aria-label': `${a.title}, view details` },
      h('span', { class: 'cc-art-badge', text: a.medium }),
      h('img', { src: url(a.image_path), alt: `${a.title} by ${a.artist?.display_name || 'artist'}`, loading: 'lazy', decoding: 'async' })),
    h('div', { class: 'cc-art-meta' },
      h('h3', {}, h('a', { href, text: a.title })),
      h('p', {}, a.artist ? h('a', { href: `artist.html?u=${encodeURIComponent(a.artist.username)}`, text: a.artist.display_name }) : ''),
      h('p', { class: 'cc-muted', text: `${a.medium} · ${a.year_created}` }),
      extra));
}

/** Virtual Easel: image is shown whole (object-fit: contain), never cropped. */
export function easel({ a, url, comp, label = 'Art of the Week' }) {
  return h('figure', { class: 'easel', style: `--ar:${formatRatio(a.format)}` },
    h('div', { class: 'easel-stage' },
      h('div', { class: 'easel-spot', 'aria-hidden': 'true' }),
      h('div', { class: 'easel-legs', 'aria-hidden': 'true' }, h('i', { class: 'leg l' }), h('i', { class: 'leg r' }), h('i', { class: 'leg b' })),
      h('a', { class: 'easel-frame', href: `artwork.html?id=${encodeURIComponent(a.id)}`, 'aria-label': `${a.title} — view details` },
        h('span', { class: 'easel-mat' }, h('img', { src: url(a.image_path), alt: `${a.title} by ${a.artist?.display_name || 'artist'}`, decoding: 'async' }))),
      h('div', { class: 'easel-tray', 'aria-hidden': 'true' }),
      h('div', { class: 'easel-floor', 'aria-hidden': 'true' })),
    h('figcaption', {},
      h('span', { class: 'cc-eyebrow', text: label }),
      h('strong', { text: a.title }),
      h('span', {}, 'by ', a.artist ? h('a', { href: `artist.html?u=${encodeURIComponent(a.artist.username)}`, text: a.artist.display_name }) : 'artist'),
      comp ? h('span', { class: 'cc-muted', text: `${comp.title} · ${fmtWeek(comp.starts_at, comp.ends_at)}` }) : null,
      h('small', { class: 'cc-muted', text: 'A digital showcase on this website — not a physical exhibition at SSAS.' })));
}

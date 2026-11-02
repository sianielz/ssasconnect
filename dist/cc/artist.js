import { client, configured, h, $, clear, mountChrome, setupNotice, artworkCard, artworkUrls, avatarUrl, safeUrl, fmtDate, fmtWeek } from './cc.js';

mountChrome();
const body = $('#body');
const username = (new URLSearchParams(location.search).get('u') || '').toLowerCase();

async function main() {
  if (!configured) { clear(body).className = ''; body.append(setupNotice()); return; }
  const sb = await client();
  const { data: p } = /^[a-z0-9_]{3,24}$/.test(username)
    ? await sb.from('cc_artist_profiles').select('*').eq('username', username).maybeSingle() : { data: null };
  clear(body).className = '';
  if (!p) { body.append(h('div', { class: 'cc-empty' }, h('h2', { text: 'Artist not found' }))); return; }
  document.title = `${p.display_name} — SSAS Creative Canvas`;
  const [{ data: arts }, { data: wins }, avatar] = await Promise.all([
    sb.from('cc_artworks').select('id,title,image_path,medium,year_created,artist:cc_artist_profiles!inner(username,display_name)')
      .eq('artist_id', p.id).eq('status', 'approved').order('approved_at', { ascending: false }),
    sb.from('cc_competition_results').select('competition:cc_competitions(title,starts_at,ends_at),artwork:cc_artworks!inner(id,title,artist_id)').eq('artwork.artist_id', p.id),
    avatarUrl(p.avatar_path),
  ]);
  const url = await artworkUrls((arts || []).map((a) => a.image_path));
  const links = (p.links || []).map(safeUrl).filter(Boolean);
  body.append(
    h('section', { class: 'cc-profile', style: 'gap:22px;flex-wrap:wrap' },
      avatar ? h('img', { class: 'cc-avatar', style: 'width:110px;height:110px', src: avatar, alt: '' }) : h('span', { class: 'cc-avatar', style: 'width:110px;height:110px', 'aria-hidden': 'true' }),
      h('div', {},
        h('span', { class: 'cc-eyebrow', text: 'Artist' }),
        h('h1', { style: 'font-size:clamp(2rem,5vw,3.4rem)', text: p.display_name }),
        h('p', { class: 'cc-muted', text: `@${p.username}${p.city ? ' · ' + p.city : ''} · Joined ${fmtDate(p.created_at)}` }),
        p.bio ? h('p', { class: 'cc-lead', style: 'white-space:pre-wrap', text: p.bio }) : null,
        (p.interests || []).map((i) => h('span', { class: 'cc-pill', style: 'margin-right:6px', text: i })),
        links.length ? h('p', {}, links.map((l) => h('a', { href: l, rel: 'noopener nofollow ugc', target: '_blank', style: 'margin-right:14px', text: new URL(l).hostname + ' ↗' }))) : null)),
    (wins || []).length ? h('section', { style: 'margin-top:28px' }, h('h2', { style: 'font-size:1.3rem;margin-bottom:8px', text: 'Achievements' }),
      wins.map((w) => h('a', { class: 'cc-badge', style: 'text-decoration:none', href: `artwork.html?id=${w.artwork.id}`, text: `★ Art of the Week · ${w.competition.title} (${fmtWeek(w.competition.starts_at, w.competition.ends_at)})` }))) : null,
    h('section', { style: 'margin-top:36px' }, h('h2', { style: 'font-size:1.6rem;margin-bottom:18px', text: 'Approved artworks' }),
      (arts || []).length ? h('div', { class: 'cc-grid' }, arts.map((a) => artworkCard(a, url))) : h('div', { class: 'cc-empty', text: 'No approved artworks yet.' })));
}
main();

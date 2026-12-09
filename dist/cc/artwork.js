import { client, configured, h, $, clear, mountChrome, setupNotice, artworkUrls, avatarUrl, session, isAdmin, toast, errMsg, fmtWeek, fmtDate } from './cc.js';
import { likeBox, commentsBox } from './social.js';

mountChrome();
const body = $('#body');
const id = new URLSearchParams(location.search).get('id');

async function main() {
  if (!configured) { clear(body).className = ''; body.append(setupNotice()); return; }
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return notFound();
  const sb = await client();
  // RLS returns the row only if it is approved, or the viewer owns it / is an admin.
  const { data: a } = await sb.from('cc_artworks')
    .select('*,artist:cc_artist_profiles(username,display_name,avatar_path,bio,city)').eq('id', id).maybeSingle();
  if (!a) return notFound();
  const sess = await session();
  const mine = sess?.user.id === a.artist_id;
  const url = await artworkUrls([a.image_path]);
  const avatar = await avatarUrl(a.artist.avatar_path);
  const { data: wins } = await sb.from('cc_competition_results')
    .select('published_at,competition:cc_competitions(title,starts_at,ends_at)').eq('winning_artwork_id', a.id);
  document.title = `${a.title} — SSAS Creative Canvas`;

  clear(body).className = '';
  body.append(h('div', { class: 'cc-split' },
    h('div', { class: 'cc-detail-img' }, h('img', { src: url(a.image_path), alt: `${a.title} by ${a.artist.display_name}`, decoding: 'async' })),
    h('div', {},
      a.status !== 'approved' ? h('p', {}, h('span', { class: `cc-pill ${a.status}`, text: `Only you${mine ? '' : ' (admin)'} can see this — status: ${a.status.replace('_', ' ')}` })) : null,
      h('span', { class: 'cc-eyebrow', text: `${a.medium} · ${a.year_created}` }),
      h('h1', { style: 'font-size:clamp(2rem,5vw,3.2rem);margin:10px 0 14px', text: a.title }),
      (wins || []).map((w) => h('span', { class: 'cc-badge', text: `★ Art of the Week · ${w.competition.title} (${fmtWeek(w.competition.starts_at, w.competition.ends_at)})` })),
      h('p', { class: 'cc-lead', style: 'white-space:pre-wrap;margin-top:18px', text: a.description }),
      h('dl', { class: 'cc-muted', style: 'display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:18px 0' },
        a.dimensions ? [h('dt', { text: 'Dimensions' }), h('dd', { style: 'margin:0', text: a.dimensions })] : null,
        a.category ? [h('dt', { text: 'Category' }), h('dd', { style: 'margin:0', text: a.category })] : null,
        a.approved_at ? [h('dt', { text: 'Featured since' }), h('dd', { style: 'margin:0', text: fmtDate(a.approved_at) })] : null),
      h('a', { class: 'cc-card cc-profile', style: 'text-decoration:none', href: `artist.html?u=${encodeURIComponent(a.artist.username)}` },
        avatar ? h('img', { class: 'cc-avatar', src: avatar, alt: '' }) : h('span', { class: 'cc-avatar', 'aria-hidden': 'true' }),
        h('span', {}, h('strong', { text: a.artist.display_name }), h('br'), h('span', { class: 'cc-muted', text: `@${a.artist.username}${a.artist.city ? ' · ' + a.artist.city : ''}` }))),
      h('p', { class: 'cc-muted', style: 'margin-top:18px;font-size:.88rem', text: 'Artwork © the artist. Shown on this website with the artist\'s permission; not an official SSAS exhibition.' }),
      a.status === 'approved' ? h('button', { class: 'cc-btn small ghost', type: 'button', onclick: () => reportDialog(sb, a, sess, mine), text: mine ? 'Request removal' : 'Report or request removal' }) : null)));
  if (a.status === 'approved') {
    const likes = await likeBox(sb, a, sess);
    body.querySelector('.cc-split > div:last-child')?.insertBefore(likes, body.querySelector('.cc-split > div:last-child h1').nextSibling);
    body.append(h('div', { class: 'cc-social' }, commentsBox(sb, a, sess, await isAdmin())));
  }
}

function notFound() {
  clear(body).className = '';
  body.append(h('div', { class: 'cc-empty' }, h('h2', { text: 'Artwork not found' }), h('p', { text: 'It may not exist, may be awaiting review, or may have been removed.' }),
    h('a', { class: 'cc-btn', href: 'creative-canvas.html#gallery', text: 'Back to gallery' })));
}

function reportDialog(sb, a, sess, mine) {
  if (!sess) { location.href = `studio.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`; return; }
  const kinds = mine ? [['removal_request', 'Remove my artwork from the site']]
    : [['copyright', 'Copyright infringement'], ['removal_request', 'I am the artist — please remove'], ['inappropriate', 'Inappropriate content'], ['other', 'Something else']];
  const err = h('p', { class: 'cc-error', role: 'alert' });
  const kind = h('select', { id: 'rk' }, kinds.map(([v, l]) => h('option', { value: v, text: l })));
  const det = h('textarea', { id: 'rd', maxlength: '1500', required: true, 'aria-describedby': 'rd-h' });
  const send = h('button', { class: 'cc-btn', type: 'submit', text: 'Send report' });
  const dlg = h('dialog', { class: 'cc-dialog', 'aria-labelledby': 'rt' },
    h('form', { method: 'dialog', class: 'cc-form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (det.value.trim().length < 10) { det.setAttribute('aria-invalid', 'true'); err.textContent = 'Please add at least 10 characters of detail.'; det.focus(); return; }
      send.disabled = true;
      const { error } = await sb.from('cc_reports').insert({ artwork_id: a.id, reporter_id: sess.user.id, kind: kind.value, details: det.value.trim() });
      send.disabled = false;
      if (error) { err.textContent = error.code === '23505' ? 'You already have an open report of this type for this artwork.' : errMsg(error); return; }
      toast('Report sent to the SSAS team.', 'ok'); dlg.close();
    } },
      h('h2', { id: 'rt', text: mine ? 'Request removal' : 'Report this artwork' }),
      h('div', { class: 'cc-field' }, h('label', { for: 'rk', text: 'Reason' }), kind),
      h('div', { class: 'cc-field' }, h('label', { for: 'rd', text: 'Details' }), det, h('small', { id: 'rd-h', text: 'Explain what is wrong or link to the original work. Only SSAS admins can read this.' })),
      err, h('div', { class: 'cc-actions' }, send, h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => dlg.close(), text: 'Cancel' }))));
  document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal();
}

main();

import { client, configured, h, $, clear, mountChrome, setupNotice, artworkCard, artworkUrls, easel, countdown,
  fmtDateTime, fmtWeek, session, toast, errMsg, MEDIA, STATUS_LABEL } from './cc.js';

mountChrome();
const ART_SELECT = 'id,title,image_path,format,medium,year_created,category,approved_at,artist:cc_artist_profiles!inner(username,display_name)';

async function boot() {
  if (!configured) {
    for (const id of ['featured-body', 'vote-body', 'gallery-body', 'archive-body']) clear($('#' + id)).className = '';
    $('#featured-body').append(setupNotice());
    for (const id of ['vote-body', 'gallery-body', 'archive-body']) $('#' + id).append(h('p', { class: 'cc-muted', text: 'Available once Creative Canvas is connected.' }));
    return;
  }
  const sb = await client();
  await Promise.all([loadFeatured(sb), loadVote(sb), loadGallery(sb)]);
}

async function loadFeatured(sb) {
  const box = clear($('#featured-body')); box.className = '';
  const arch = clear($('#archive-body')); arch.className = '';
  const { data, error } = await sb.from('cc_competition_results')
    .select(`published_at,competition:cc_competitions(title,starts_at,ends_at),artwork:cc_artworks(${ART_SELECT})`)
    .order('published_at', { ascending: false }).limit(60);
  if (error) { box.append(h('p', { class: 'cc-error', text: 'Could not load the showcase.' })); return; }
  const rows = (data || []).filter((r) => r.artwork);
  if (!rows.length) {
    arch.append(h('div', { class: 'cc-empty', text: 'No winners yet.' }));
    // No winner yet: put the newest approved artwork on the easel, clearly labelled as "Featured" (not Art of the Week).
    const { data: latest } = await sb.from('cc_artworks').select(ART_SELECT).eq('status', 'approved').order('approved_at', { ascending: false }).limit(1);
    if (latest?.length) {
      const a = latest[0]; const url = await artworkUrls([a.image_path]);
      const fig = easel({ a, url, comp: null, label: 'Featured artwork' });
      box.append(fig, h('p', { class: 'cc-muted', style: 'text-align:center;margin-top:18px', text: 'The first Art of the Week will be chosen by community vote. Until then, here is our newest artwork.' }));
      import('./easel3d.js').then((m) => m.upgradeEasel(fig, url(a.image_path), a.title, a.format)).catch(() => {});
      return;
    }
    box.append(h('div', { class: 'cc-empty', text: 'The first artwork will appear here as soon as it is approved. Submit yours!' }));
    return;
  }
  const url = await artworkUrls(rows.map((r) => r.artwork.image_path));
  const fig = easel({ a: rows[0].artwork, url, comp: rows[0].competition });
  box.append(fig);
  import('./easel3d.js').then((m) => m.upgradeEasel(fig, url(rows[0].artwork.image_path), rows[0].artwork.title, rows[0].artwork.format)).catch(() => {});
  if (rows.length === 1) { arch.append(h('div', { class: 'cc-empty', text: 'The archive will grow with every weekly result.' })); return; }
  arch.append(h('div', { class: 'cc-archive' }, rows.slice(1).map((r) =>
    artworkCard(r.artwork, url, h('p', { class: 'cc-muted', text: `${r.competition.title} · ${fmtWeek(r.competition.starts_at, r.competition.ends_at)}` })))));
}

async function loadVote(sb) {
  const box = clear($('#vote-body')); box.className = '';
  const { data: comps, error } = await sb.from('cc_competitions_v').select('*')
    .in('effective_status', ['voting_open', 'scheduled', 'voting_closed']).order('ends_at', { ascending: false }).limit(5);
  if (error) { box.append(h('p', { class: 'cc-error', text: 'Could not load the competition.' })); return; }
  const comp = (comps || []).find((c) => c.effective_status === 'voting_open')
    || (comps || []).find((c) => c.effective_status === 'scheduled') || (comps || [])[0];
  if (!comp) { box.append(h('div', { class: 'cc-empty', text: 'No competition is running right now. Check back soon.' })); return; }

  const { data: entries } = await sb.from('cc_competition_entries')
    .select(`artwork:cc_artworks(${ART_SELECT})`).eq('competition_id', comp.id);
  const arts = (entries || []).map((e) => e.artwork).filter(Boolean);
  const url = await artworkUrls(arts.map((a) => a.image_path));
  const sess = await session();
  let myVote = null;
  if (sess) myVote = (await sb.from('cc_competition_votes').select('artwork_id').eq('competition_id', comp.id).maybeSingle()).data?.artwork_id || null;

  const open = comp.effective_status === 'voting_open';
  const count = h('span', { class: 'cc-count' });
  box.append(h('div', { class: 'cc-vote-head' },
    h('h3', { text: comp.title }),
    h('span', { class: `cc-pill ${comp.effective_status}`, text: STATUS_LABEL[comp.effective_status] }),
    open ? count : null,
    h('span', { class: 'cc-muted', text: open ? `Closes ${fmtDateTime(comp.ends_at)}` : `Voting window: ${fmtDateTime(comp.starts_at)} → ${fmtDateTime(comp.ends_at)}` })));
  if (comp.description) box.append(h('p', { class: 'cc-lead', text: comp.description }));
  if (open) countdown(count, comp.ends_at, () => loadVote(sb));
  box.append(h('p', { class: 'cc-muted', text: open
    ? 'One vote per member, and you cannot vote for your own work. Vote totals stay hidden until voting closes.'
    : comp.effective_status === 'scheduled' ? 'Voting has not started yet.' : 'Voting has closed. The result will be published after review.' }));
  if (!arts.length) { box.append(h('div', { class: 'cc-empty', text: 'No artworks have been selected for this competition yet.' })); return; }

  const vote = async (a, btn) => {
    if (!confirm(`Vote for “${a.title}”? You can vote only once in this competition and cannot change it.`)) return;
    btn.disabled = true;
    const { error: e } = await sb.rpc('cc_cast_vote', { p_competition: comp.id, p_artwork: a.id });
    if (e) { toast(errMsg(e), 'error'); btn.disabled = false; return; }
    toast('Your vote has been recorded. Thank you!', 'ok'); loadVote(sb);
  };
  box.append(h('div', { class: 'cc-grid' }, arts.map((a) => {
    let extra = null;
    if (open) {
      if (myVote === a.id) extra = h('p', {}, h('span', { class: 'cc-pill approved', text: '✓ Your vote' }));
      else if (myVote) extra = null;
      else if (!sess) extra = h('a', { class: 'cc-btn small ghost', href: `studio.html?next=${encodeURIComponent('creative-canvas.html#vote')}`, text: 'Sign in to vote' });
      else { const b = h('button', { class: 'cc-btn small', type: 'button', text: 'Vote for this artwork' }); b.addEventListener('click', () => vote(a, b)); extra = b; }
    }
    return artworkCard(a, url, extra);
  })));
  if (open && myVote) box.append(h('p', { role: 'status', class: 'cc-count', text: 'You have voted in this competition. Results will be published after voting closes.' }));
}

/* ---------------- gallery ---------------- */
const PAGE = 24;
let page = 0;
const form = $('#filters');
for (const m of MEDIA) $('select[name=medium]', form).append(h('option', { value: m, text: m[0].toUpperCase() + m.slice(1) }));

async function loadGallery(sb, append = false) {
  const body = $('#gallery-body'); const more = $('#more');
  if (!append) { page = 0; clear(body).className = 'cc-loading'; body.textContent = 'Loading…'; more.hidden = true; }
  const f = new FormData(form);
  let q = sb.from('cc_artworks').select(ART_SELECT).eq('status', 'approved');
  if (f.get('medium')) q = q.eq('medium', f.get('medium'));
  if (f.get('category')) q = q.eq('category', f.get('category'));
  const artist = (f.get('artist') || '').trim().replace(/[%,()]/g, '');
  if (artist) q = q.ilike('artist.display_name', `%${artist}%`);
  const sort = f.get('sort');
  q = sort === 'title' ? q.order('title') : q.order('approved_at', { ascending: sort === 'old' });
  const { data, error } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
  if (error) { clear(body).className = ''; body.append(h('p', { class: 'cc-error', text: 'Could not load the gallery.' })); return; }
  if (!append) { clear(body).className = ''; body.append(h('div', { class: 'cc-grid', id: 'grid' })); }
  const url = await artworkUrls(data.map((a) => a.image_path));
  const grid = $('#grid');
  if (!data.length && !append) clear(body).append(h('div', { class: 'cc-empty', text: 'No artworks match yet.' }));
  const { data: st } = data.length ? await sb.from('cc_artwork_stats').select('artwork_id,likes,comments').in('artwork_id', data.map((a) => a.id)) : { data: [] };
  const stat = Object.fromEntries((st || []).map((r) => [r.artwork_id, r]));
  data.forEach((a) => grid.append(artworkCard(a, url, h('p', { class: 'cc-card-stats', 'aria-label': `${stat[a.id]?.likes || 0} likes, ${stat[a.id]?.comments || 0} comments` }, h('span', { text: `♥ ${stat[a.id]?.likes || 0}` }), h('span', { text: `💬 ${stat[a.id]?.comments || 0}` })))));
  more.hidden = data.length < PAGE;
  if (!append) refreshCategories(sb);
}
async function refreshCategories(sb) {
  const sel = $('select[name=category]', form); if (sel.options.length > 1) return;
  const { data } = await sb.from('cc_artworks').select('category').eq('status', 'approved').not('category', 'is', null).limit(500);
  [...new Set((data || []).map((r) => r.category))].sort().forEach((c) => sel.append(h('option', { value: c, text: c })));
}
if (configured) {
  const sb = await client();
  let t; form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => loadGallery(sb), 250); });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#more').addEventListener('click', () => { page++; loadGallery(sb, true); });
}
await boot();

// Admin UI. Every privileged action is a server-side RPC or an RLS-protected write;
// this page only decides what to show. Non-admins get no data from the server.
import { client, configured, h, $, clear, mountChrome, setupNotice, artworkUrls, session, isAdmin, toast, errMsg,
  fmtDateTime, fmtWeek, localInputToIso, isoToLocalInput, STATUS_LABEL } from './cc.js';

mountChrome();
const body = $('#body');
const TABS = [['overview', 'Overview'], ['submissions', 'Artwork Submissions'], ['gallery', 'Approved Gallery'],
  ['competitions', 'Weekly Competitions'], ['results', 'Voting Results'], ['winners', 'Featured Winners'], ['reports', 'Moderation Reports']];
let sb, tab = 'overview';
const ART = '*,artist:cc_artist_profiles(username,display_name,city)';

async function main() {
  if (!configured) { clear(body).className = ''; body.append(setupNotice()); return; }
  sb = await client();
  clear(body).className = '';
  if (!(await session())) { body.append(h('div', { class: 'cc-card cc-notice' }, h('h2', { text: 'Sign in required' }), h('a', { class: 'cc-btn', href: 'studio.html?next=admin.html', text: 'Sign in' }))); return; }
  if (!(await isAdmin())) { body.append(h('div', { class: 'cc-card cc-notice' }, h('h2', { text: 'No access' }), h('p', { text: 'This account is not a Creative Canvas administrator.' }))); return; }
  await sb.rpc('cc_sync_competitions');
  shell(); show();
}

function shell() {
  const tabs = h('div', { class: 'cc-tabs', role: 'tablist', 'aria-label': 'Admin sections' }, TABS.map(([k, l]) =>
    h('button', { role: 'tab', id: 'tab-' + k, 'aria-selected': String(k === tab), 'aria-controls': 'panel', onclick: () => { tab = k; shell.update(); show(); }, text: l })));
  shell.update = () => tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.id === 'tab-' + tab)));
  body.append(tabs, h('div', { id: 'panel', role: 'tabpanel', 'aria-live': 'polite' }));
}
async function show() {
  const p = clear($('#panel')); p.append(h('div', { class: 'cc-loading', text: 'Loading…' }));
  try {
    const view = { overview, submissions: () => artworks(['pending', 'changes_requested', 'rejected', 'unpublished', 'approved'], 'pending'), gallery: () => artworks(['approved'], 'approved', true),
      competitions, results, winners, reports }[tab];
    const node = await view(); clear(p).append(node);
  } catch (e) { clear(p).append(h('p', { class: 'cc-error', text: errMsg(e) })); }
}
const refresh = () => show();

function noteDialog(title, { required, label = 'Message to the artist', confirm = 'Confirm' } = {}) {
  return new Promise((resolve) => {
    const ta = h('textarea', { id: 'nd', maxlength: '500' });
    const err = h('p', { class: 'cc-error', role: 'alert' });
    const dlg = h('dialog', { class: 'cc-dialog', 'aria-labelledby': 'ndt' },
      h('form', { method: 'dialog', class: 'cc-form', onsubmit: (e) => {
        e.preventDefault();
        if (required && ta.value.trim().length < 5) { ta.setAttribute('aria-invalid', 'true'); err.textContent = 'Please write at least 5 characters.'; ta.focus(); return; }
        dlg.dataset.value = ta.value.trim(); dlg.close('ok');
      } }, h('h2', { id: 'ndt', text: title }), h('div', { class: 'cc-field' }, h('label', { for: 'nd', text: label + (required ? '' : ' (optional)') }), ta), err,
        h('div', { class: 'cc-actions' }, h('button', { class: 'cc-btn', type: 'submit', text: confirm }), h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => dlg.close('cancel'), text: 'Cancel' }))));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok' ? dlg.dataset.value : null); dlg.remove(); });
    document.body.append(dlg); dlg.showModal();
  });
}
async function moderate(a, action, ask) {
  let note = null;
  if (ask) { note = await noteDialog(ask.title, ask); if (note === null) return; }
  const { error } = await sb.rpc('cc_moderate_artwork', { p_id: a.id, p_action: action, p_note: note || null });
  if (error) return toast(errMsg(error), 'error');
  toast('Done.', 'ok'); refresh();
}

/* ---------------------------------------------------------- overview -- */
async function overview() {
  const { data: s, error } = await sb.rpc('cc_admin_stats'); if (error) throw error;
  let active = null;
  if (s.active_competition) active = (await sb.from('cc_competitions').select('title').eq('id', s.active_competition).maybeSingle()).data;
  const stat = (n, l) => h('div', { class: 'cc-stat' }, h('b', { text: String(n) }), h('span', { class: 'cc-muted', text: l }));
  return h('div', {}, h('div', { class: 'cc-stats' },
    stat(s.pending, 'Pending submissions'), stat(s.approved, 'Approved artworks'), stat(active ? active.title : 'None', 'Active competition'),
    stat(s.total_votes, 'Total valid votes'), stat(s.featured_artists, 'Featured artists'), stat(s.open_reports, 'Open reports')),
    h('p', { class: 'cc-muted', text: 'All numbers are live counts from the database.' }));
}

/* ----------------------------------------------------------- artworks -- */
async function artworks(statuses, initial, gallery = false) {
  const wrap = h('div', {});
  const sel = h('select', { id: 'fs', 'aria-label': 'Status' }, gallery ? null : [h('option', { value: '', text: 'All statuses' }), ...statuses.map((s) => h('option', { value: s, selected: s === initial, text: STATUS_LABEL[s] }))]);
  const q = h('input', { type: 'search', placeholder: 'Search title or artist', 'aria-label': 'Search' });
  const list = h('div', {});
  wrap.append(h('div', { class: 'cc-filters' }, gallery ? null : h('label', {}, 'Status', sel), h('label', {}, 'Search', q)), list);
  const load = async () => {
    clear(list).append(h('div', { class: 'cc-loading', text: 'Loading…' }));
    let query = sb.from('cc_artworks').select(ART).order('submitted_at', { ascending: false, nullsFirst: false }).limit(200);
    query = gallery ? query.eq('status', 'approved') : sel.value ? query.eq('status', sel.value) : query.neq('status', 'draft');
    const { data, error } = await query; if (error) { clear(list).append(h('p', { class: 'cc-error', text: errMsg(error) })); return; }
    const term = q.value.trim().toLowerCase();
    const rows = data.filter((a) => !term || a.title.toLowerCase().includes(term) || a.artist.display_name.toLowerCase().includes(term) || a.artist.username.includes(term));
    const url = await artworkUrls(rows.map((a) => a.image_path));
    const { data: logs } = rows.length ? await sb.from('cc_artwork_moderation_logs').select('*').in('artwork_id', rows.map((a) => a.id)).order('created_at') : { data: [] };
    clear(list);
    if (!rows.length) { list.append(h('div', { class: 'cc-empty', text: 'Nothing here.' })); return; }
    list.append(h('ul', { class: 'cc-list' }, rows.map((a) => artRow(a, url, (logs || []).filter((l) => l.artwork_id === a.id)))));
  };
  sel.addEventListener('change', load); let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  await load(); return wrap;
}
function artRow(a, url, logs) {
  return h('li', { class: 'cc-row', style: 'grid-template-columns:150px 1fr auto;align-items:start' },
    h('a', { href: url(a.image_path), target: '_blank', rel: 'noopener', 'aria-label': 'Open full image' }, h('img', { src: url(a.image_path), alt: `Preview of ${a.title}`, style: 'width:150px;height:150px' })),
    h('div', {},
      h('h3', {}, a.title, ' ', h('span', { class: `cc-pill ${a.status}`, text: STATUS_LABEL[a.status] })),
      h('p', { class: 'cc-muted', style: 'margin:4px 0', text: `${a.artist.display_name} (@${a.artist.username})${a.artist.city ? ' · ' + a.artist.city : ''} · ${a.medium} · ${a.year_created} · ${a.format}${a.dimensions ? ' · ' + a.dimensions : ''}` }),
      h('p', { style: 'white-space:pre-wrap;margin:6px 0', text: a.description }),
      h('p', { class: 'cc-muted', style: 'font-size:.85rem;margin:0', text: `Submitted ${a.submitted_at ? fmtDateTime(a.submitted_at) : '—'}${a.reviewed_at ? ` · Reviewed ${fmtDateTime(a.reviewed_at)}` : ''}` }),
      a.review_note ? h('p', { class: 'cc-note', text: `Last note: ${a.review_note}` }) : null,
      logs.length ? h('details', { style: 'margin-top:6px' }, h('summary', { text: `History (${logs.length})` }),
        h('ul', { style: 'font-size:.85rem;padding-left:18px' }, logs.map((l) => h('li', { text: `${fmtDateTime(l.created_at)} — ${l.action.replace('_', ' ')}${l.note ? ': ' + l.note : ''}` })))) : null),
    h('div', { class: 'cc-actions', style: 'flex-direction:column' },
      a.status === 'pending' ? [
        h('button', { class: 'cc-btn small', type: 'button', onclick: () => moderate(a, 'approve'), text: 'Approve' }),
        h('button', { class: 'cc-btn small ghost', type: 'button', onclick: () => moderate(a, 'request_changes', { title: 'Request changes', required: true, confirm: 'Send request' }), text: 'Request changes' }),
        h('button', { class: 'cc-btn small danger', type: 'button', onclick: () => moderate(a, 'reject', { title: 'Reject artwork', required: true, confirm: 'Reject' }), text: 'Reject' })] : null,
      a.status === 'approved' ? h('button', { class: 'cc-btn small danger', type: 'button', onclick: () => moderate(a, 'unpublish', { title: 'Unpublish artwork', required: true, label: 'Reason (shown to the artist)', confirm: 'Unpublish' }), text: 'Unpublish' }) : null,
      a.status === 'unpublished' ? h('button', { class: 'cc-btn small', type: 'button', onclick: () => moderate(a, 'republish'), text: 'Republish' }) : null));
}

/* ------------------------------------------------------ competitions --- */
async function competitions() {
  const wrap = h('div', {});
  const { data: comps, error } = await sb.from('cc_competitions_v').select('*').order('starts_at', { ascending: false }); if (error) throw error;
  wrap.append(h('div', { class: 'cc-actions', style: 'margin:12px 0' }, h('button', { class: 'cc-btn', type: 'button', onclick: () => compForm(), text: 'New weekly competition' })),
    h('p', { class: 'cc-muted', text: 'All times are in the website timezone. Scheduled competitions open at the start time and close automatically at the end time.' }));
  if (!comps.length) wrap.append(h('div', { class: 'cc-empty', text: 'No competitions yet.' }));
  wrap.append(h('ul', { class: 'cc-list' }, comps.map((c) => h('li', { class: 'cc-row', style: 'grid-template-columns:1fr auto' },
    h('div', {}, h('h3', {}, c.title, ' ', h('span', { class: `cc-pill ${c.effective_status}`, text: STATUS_LABEL[c.effective_status] })),
      h('p', { class: 'cc-muted', style: 'margin:4px 0', text: `${fmtDateTime(c.starts_at)} → ${fmtDateTime(c.ends_at)} · tie-break: ${c.tie_break === 'admin_choice' ? 'admin choice (fallback: earliest entry)' : 'earliest entry'}` })),
    h('div', { class: 'cc-actions' },
      c.status !== 'results_published' ? h('button', { class: 'cc-btn small ghost', type: 'button', onclick: () => compForm(c), text: 'Edit' }) : null,
      h('button', { class: 'cc-btn small ghost', type: 'button', onclick: () => entriesDialog(c), text: 'Entries' }),
      c.status === 'draft' ? h('button', { class: 'cc-btn small danger', type: 'button', onclick: async () => { if (!confirm(`Delete draft “${c.title}”?`)) return; const r = await sb.from('cc_competitions').delete().eq('id', c.id); r.error ? toast(errMsg(r.error), 'error') : refresh(); }, text: 'Delete' }) : null)))));
  return wrap;
}
function compForm(c) {
  const f = {
    title: h('input', { id: 'ct', type: 'text', value: c?.title || '', required: true, maxlength: '120' }),
    desc: h('textarea', { id: 'cd', maxlength: '1000', text: c?.description || '' }),
    start: h('input', { id: 'cs', type: 'datetime-local', required: true, value: c ? isoToLocalInput(c.starts_at) : '' }),
    end: h('input', { id: 'ce', type: 'datetime-local', required: true, value: c ? isoToLocalInput(c.ends_at) : '' }),
    tie: h('select', { id: 'cb' }, [['earliest_entry', 'Earliest entry wins'], ['admin_choice', 'Admin chooses (fallback: earliest entry)']].map(([v, l]) => h('option', { value: v, selected: c?.tie_break === v, text: l }))),
    status: h('select', { id: 'cx' }, ['draft', 'scheduled', 'voting_open', 'voting_closed'].map((s) => h('option', { value: s, selected: (c?.status || 'draft') === s, text: STATUS_LABEL[s] }))),
  };
  const err = h('p', { class: 'cc-error', role: 'alert' });
  const L = (id, t, el) => h('div', { class: 'cc-field' }, h('label', { for: id, text: t }), el);
  const dlg = h('dialog', { class: 'cc-dialog', 'aria-labelledby': 'cft' },
    h('form', { method: 'dialog', class: 'cc-form', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (f.title.value.trim().length < 3 || !f.start.value || !f.end.value) { err.textContent = 'Title, start and end are required.'; return; }
      const row = { title: f.title.value.trim(), description: f.desc.value.trim() || null, starts_at: localInputToIso(f.start.value), ends_at: localInputToIso(f.end.value), tie_break: f.tie.value, status: f.status.value };
      if (new Date(row.ends_at) <= new Date(row.starts_at)) { err.textContent = 'The end must be after the start.'; return; }
      const r = c ? await sb.from('cc_competitions').update(row).eq('id', c.id) : await sb.from('cc_competitions').insert({ ...row, created_by: (await session()).user.id });
      if (r.error) { err.textContent = errMsg(r.error); return; }
      dlg.close(); toast('Saved.', 'ok'); refresh();
    } }, h('h2', { id: 'cft', text: c ? 'Edit competition' : 'New weekly competition' }),
      L('ct', 'Title', f.title), L('cd', 'Description', f.desc), h('div', { class: 'cc-two' }, L('cs', 'Starts', f.start), L('ce', 'Ends', f.end)),
      L('cb', 'Tie-break policy', f.tie), L('cx', 'Status', f.status), err,
      h('div', { class: 'cc-actions' }, h('button', { class: 'cc-btn', type: 'submit', text: 'Save' }), h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => dlg.close(), text: 'Cancel' }))));
  dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}
async function entriesDialog(c) {
  const locked = !['draft', 'scheduled'].includes(c.effective_status);
  const [{ data: arts }, { data: ents }] = await Promise.all([
    sb.from('cc_artworks').select(ART).eq('status', 'approved').order('approved_at', { ascending: false }).limit(300),
    sb.from('cc_competition_entries').select('artwork_id').eq('competition_id', c.id)]);
  const has = new Set((ents || []).map((e) => e.artwork_id));
  const { data: won } = await sb.from('cc_competition_results').select('winning_artwork_id');
  const winners = new Set((won || []).map((w) => w.winning_artwork_id));
  const url = await artworkUrls((arts || []).map((a) => a.image_path));
  const uid = (await session()).user.id;
  const dlg = h('dialog', { class: 'cc-dialog', style: 'max-width:680px', 'aria-labelledby': 'edt' },
    h('h2', { id: 'edt', text: `Entries — ${c.title}` }),
    h('p', { class: 'cc-muted', text: locked ? 'Entries are locked because voting has started.' : 'Only approved artworks are eligible. Previous winners cannot re-enter.' }),
    h('ul', { class: 'cc-list', style: 'max-height:55vh;overflow:auto' }, (arts || []).map((a) => {
      const cb = h('input', { type: 'checkbox', id: 'e-' + a.id, checked: has.has(a.id), disabled: locked || winners.has(a.id) });
      cb.addEventListener('change', async () => {
        cb.disabled = true;
        const r = cb.checked ? await sb.from('cc_competition_entries').insert({ competition_id: c.id, artwork_id: a.id, added_by: uid })
          : await sb.from('cc_competition_entries').delete().eq('competition_id', c.id).eq('artwork_id', a.id);
        cb.disabled = false; if (r.error) { toast(errMsg(r.error), 'error'); cb.checked = !cb.checked; }
      });
      return h('li', { class: 'cc-row', style: 'grid-template-columns:auto 64px 1fr' }, cb, h('img', { src: url(a.image_path), alt: '', style: 'width:64px;height:64px' }),
        h('label', { for: 'e-' + a.id }, h('strong', { text: a.title }), h('br'), h('span', { class: 'cc-muted', text: `${a.artist.display_name}${winners.has(a.id) ? ' · previous winner' : ''}` })));
    })),
    h('div', { class: 'cc-actions', style: 'margin-top:14px' }, h('button', { class: 'cc-btn', type: 'button', onclick: () => dlg.close(), text: 'Done' })));
  dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}

/* ----------------------------------------------------------- results --- */
async function results() {
  const { data: comps, error } = await sb.from('cc_competitions_v').select('*').in('effective_status', ['voting_closed', 'results_published']).order('ends_at', { ascending: false }); if (error) throw error;
  if (!comps.length) return h('div', { class: 'cc-empty', text: 'No competition has finished voting yet. Totals stay hidden while voting is open.' });
  const out = h('div', {});
  for (const c of comps) {
    const { data: tally, error: te } = await sb.rpc('cc_tally', { p_competition: c.id });
    if (te) { out.append(h('p', { class: 'cc-error', text: errMsg(te) })); continue; }
    const ids = tally.map((t) => t.artwork_id);
    const { data: arts } = ids.length ? await sb.from('cc_artworks').select(ART).in('id', ids) : { data: [] };
    const by = Object.fromEntries((arts || []).map((a) => [a.id, a]));
    const top = tally.length ? Number(tally[0].votes) : 0; const tied = tally.filter((t) => Number(t.votes) === top && top > 0);
    const total = tally.reduce((s, t) => s + Number(t.votes), 0);
    const pick = tied.length > 1 && c.tie_break === 'admin_choice' && c.status !== 'results_published'
      ? h('select', { 'aria-label': 'Choose winner among tied artworks' }, tied.map((t) => h('option', { value: t.artwork_id, text: by[t.artwork_id]?.title || t.artwork_id }))) : null;
    out.append(h('section', { class: 'cc-card', style: 'margin:16px 0' },
      h('h3', {}, c.title, ' ', h('span', { class: `cc-pill ${c.effective_status}`, text: STATUS_LABEL[c.effective_status] })),
      h('p', { class: 'cc-muted', text: `${total} valid vote${total === 1 ? '' : 's'}${tied.length > 1 ? ` · ${tied.length}-way tie at the top` : ''}` }),
      h('table', { class: 'cc-table' }, h('thead', {}, h('tr', {}, ['Artwork', 'Artist', 'Votes'].map((x) => h('th', { text: x })))),
        h('tbody', {}, tally.map((t) => h('tr', {}, h('td', { text: by[t.artwork_id]?.title || '(unpublished)' }), h('td', { text: by[t.artwork_id]?.artist.display_name || '' }), h('td', { text: String(t.votes) }))))),
      c.status !== 'results_published' ? h('div', { class: 'cc-actions', style: 'margin-top:14px' }, pick,
        h('button', { class: 'cc-btn', type: 'button', disabled: total === 0, onclick: async () => {
          if (!confirm('Publish the official result? This is final.')) return;
          const r = await sb.rpc('cc_publish_result', { p_competition: c.id, p_artwork: pick ? pick.value : null });
          r.error ? toast(errMsg(r.error), 'error') : (toast('Result published.', 'ok'), refresh());
        }, text: 'Confirm & publish result' })) : null));
  }
  return out;
}

async function winners() {
  const { data, error } = await sb.from('cc_competition_results').select(`*,competition:cc_competitions(title,starts_at,ends_at),artwork:cc_artworks(id,title,image_path,artist:cc_artist_profiles(display_name,username))`).order('published_at', { ascending: false }); if (error) throw error;
  if (!data.length) return h('div', { class: 'cc-empty', text: 'No results published yet.' });
  const url = await artworkUrls(data.map((r) => r.artwork?.image_path));
  return h('ul', { class: 'cc-list' }, data.map((r) => h('li', { class: 'cc-row' }, h('img', { src: url(r.artwork?.image_path), alt: '' }),
    h('div', {}, h('h3', { text: r.artwork?.title || '(unpublished artwork)' }), h('p', { class: 'cc-muted', style: 'margin:2px 0', text: `${r.artwork?.artist.display_name || ''} · ${r.competition.title} (${fmtWeek(r.competition.starts_at, r.competition.ends_at)})` }),
      h('p', { class: 'cc-muted', style: 'margin:0', text: `${r.vote_count} of ${r.total_votes} votes${r.tie_note ? ' · ' + r.tie_note : ''} · published ${fmtDateTime(r.published_at)}` })),
    h('span'))));
}

async function reports() {
  const wrap = h('div', {});
  const sel = h('select', { 'aria-label': 'Report status' }, [['open', 'Open'], ['', 'All'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed']].map(([v, l]) => h('option', { value: v, text: l })));
  const list = h('div', {}); wrap.append(h('div', { class: 'cc-filters' }, h('label', {}, 'Status', sel)), list);
  const load = async () => {
    clear(list);
    let q = sb.from('cc_reports').select('*,artwork:cc_artworks(id,title,status,artist:cc_artist_profiles(display_name,username))').order('created_at', { ascending: false }).limit(200);
    if (sel.value) q = q.eq('status', sel.value);
    const { data, error } = await q; if (error) { list.append(h('p', { class: 'cc-error', text: errMsg(error) })); return; }
    if (!data.length) { list.append(h('div', { class: 'cc-empty', text: 'No reports.' })); return; }
    list.append(h('ul', { class: 'cc-list' }, data.map((r) => h('li', { class: 'cc-row', style: 'grid-template-columns:1fr auto' },
      h('div', {}, h('h3', {}, r.kind.replace('_', ' '), ' · ', h('a', { href: `artwork.html?id=${r.artwork.id}`, text: r.artwork.title }), ' ', h('span', { class: `cc-pill ${r.status === 'open' ? 'pending' : 'approved'}`, text: r.status })),
        h('p', { class: 'cc-muted', style: 'margin:2px 0', text: `Artist: ${r.artwork.artist.display_name} · artwork is ${r.artwork.status} · ${fmtDateTime(r.created_at)}` }),
        h('p', { style: 'white-space:pre-wrap', text: r.details }), r.admin_note ? h('p', { class: 'cc-note', text: r.admin_note }) : null),
      r.status === 'open' ? h('div', { class: 'cc-actions', style: 'flex-direction:column' },
        r.artwork.status === 'approved' ? h('button', { class: 'cc-btn small danger', type: 'button', onclick: async () => { const n = await noteDialog('Take down artwork', { required: true, label: 'Reason (shown to the artist)', confirm: 'Unpublish' }); if (n === null) return; const x = await sb.rpc('cc_moderate_artwork', { p_id: r.artwork.id, p_action: 'unpublish', p_note: n }); x.error ? toast(errMsg(x.error), 'error') : (await sb.from('cc_reports').update({ status: 'resolved', admin_note: 'Artwork unpublished.' }).eq('id', r.id), load()); }, text: 'Unpublish artwork' }) : null,
        h('button', { class: 'cc-btn small ghost', type: 'button', onclick: async () => { const n = await noteDialog('Resolve report', { label: 'Internal note' }); if (n === null) return; await sb.from('cc_reports').update({ status: 'resolved', admin_note: n || null }).eq('id', r.id); load(); }, text: 'Resolve' }),
        h('button', { class: 'cc-btn small ghost', type: 'button', onclick: async () => { const n = await noteDialog('Dismiss report', { label: 'Internal note' }); if (n === null) return; await sb.from('cc_reports').update({ status: 'dismissed', admin_note: n || null }).eq('id', r.id); load(); }, text: 'Dismiss' })) : h('span')))));
  };
  sel.addEventListener('change', load); await load(); return wrap;
}

main();

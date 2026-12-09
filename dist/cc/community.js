// Community chat rooms: signed-in members only, public rooms (no private messages), realtime + polling fallback.
import { client, configured, h, $, clear, mountChrome, setupNotice, session, myProfile, isAdmin, toast, errMsg } from './cc.js';
import { timeAgo, avatarOf } from './social.js';

mountChrome();
const body = $('#body');
const LIMIT = 60;
let sb, sess, me, admin, rooms = [], room = null, channel = null, timer = null, lastKey = '';
const profiles = new Map();

async function main() {
  if (!configured) { clear(body).className = ''; body.append(setupNotice()); return; }
  sb = await client(); sess = await session();
  clear(body).className = '';
  if (!sess) {
    body.append(h('div', { class: 'cc-card cc-notice' }, h('h2', { text: 'Sign in to join the chat' }),
      h('p', { text: 'The community chat is for signed-in members. Create a free account, make an artist profile, and say hi.' }),
      h('p', {}, h('a', { class: 'cc-btn', href: 'studio.html?next=community.html', text: 'Sign in or create an account' }))));
    return;
  }
  [me, admin] = await Promise.all([myProfile(), isAdmin()]);
  const { data } = await sb.from('cc_chat_rooms').select('*').order('position');
  rooms = data || [];
  if (!rooms.length) { body.append(h('div', { class: 'cc-empty', text: 'No chat rooms yet.' })); return; }
  const status = (await sb.from('cc_member_status').select('banned,muted_until,reason').eq('user_id', sess.user.id).maybeSingle()).data;
  const restricted = status && (status.banned || (status.muted_until && new Date(status.muted_until) > new Date()));
  body.append(...[
    h('div', { class: 'cc-card', style: 'margin:18px 0;background:var(--peach)' }, h('strong', { text: 'House rules: ' }),
      'be kind, give useful feedback, and never share personal details (address, phone, school). There are no private messages here. Report anything that worries you.'),
    restricted ? h('div', { class: 'cc-note', role: 'status', text: status.banned ? 'Your account is restricted from posting.' : `You are muted until ${new Date(status.muted_until).toLocaleString()}.${status.reason ? ' Reason: ' + status.reason : ''}` }) : null,
    h('div', { class: 'cc-tabs', role: 'tablist', 'aria-label': 'Chat rooms', id: 'room-tabs' }),
    h('div', { id: 'chat' })].filter(Boolean));
  drawTabs(); openRoom(new URLSearchParams(location.search).get('room') || rooms[0].slug);
}

function drawTabs() {
  const tabs = clear($('#room-tabs'));
  rooms.forEach((r) => tabs.append(h('button', { role: 'tab', 'aria-selected': String(r.slug === room?.slug), onclick: () => openRoom(r.slug), text: r.title })));
}

async function author(id) {
  if (profiles.has(id)) return profiles.get(id);
  const { data } = await sb.from('cc_artist_profiles').select('id,username,display_name,avatar_path').eq('id', id).maybeSingle();
  profiles.set(id, data || { id, display_name: 'Member' }); return profiles.get(id);
}

function openRoom(slug) {
  if (channel) { sb.removeChannel(channel); channel = null; }
  clearInterval(timer);
  room = rooms.find((r) => r.slug === slug) || rooms[0]; lastKey = '';
  history.replaceState(null, '', `?room=${room.slug}`); drawTabs();
  const readOnly = room.admin_only && !admin;
  const list = h('div', { class: 'cc-chat-list', role: 'log', 'aria-live': 'polite', 'aria-label': `${room.title} messages`, tabindex: '0' }, h('div', { class: 'cc-loading', text: 'Loading…' }));
  const ta = h('textarea', { maxlength: '500', rows: '2', placeholder: readOnly ? 'Only the SSAS team can post here.' : 'Write a message…  (Enter to send, Shift+Enter for a new line)', 'aria-label': 'Message', disabled: readOnly || !me });
  const err = h('p', { class: 'cc-error', role: 'alert' });
  const send = h('button', { class: 'cc-btn', type: 'submit', text: 'Send', disabled: readOnly || !me });
  const form = h('form', { class: 'cc-chat-form', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; const text = ta.value.trim(); if (!text) return;
    send.disabled = true;
    const { data, error } = await sb.from('cc_chat_messages').insert({ room: room.slug, author_id: me.id, body: text }).select('id,room,body,created_at,author_id,deleted').single();
    send.disabled = false;
    if (error) { err.textContent = error.code === '42501' ? 'Your account cannot post right now (muted or restricted).' : errMsg(error); return; }
    ta.value = ''; add(data); ta.focus();
  } }, ta, send);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  clear($('#chat')).append(h('p', { class: 'cc-muted', text: room.description || '' }), list, me ? form : h('p', {}, h('a', { class: 'cc-btn small', href: 'studio.html?next=community.html', text: 'Create your artist profile to chat' })), err);
  const state = { list };
  window.__chat = state;
  refresh(true);
  channel = sb.channel(`room-${room.slug}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cc_chat_messages', filter: `room=eq.${room.slug}` }, (p) => add(p.new)).subscribe();
  timer = setInterval(() => { if (!document.hidden) refresh(false); }, 10000);   // catches deletions and any missed realtime event
}

const nearBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 90;

async function refresh(first) {
  const list = window.__chat.list;
  const { data, error } = await sb.from('cc_chat_messages').select('id,room,body,created_at,author_id,deleted').eq('room', room.slug).order('id', { ascending: false }).limit(LIMIT);
  if (error) { if (first) clear(list).append(h('p', { class: 'cc-error', text: 'Could not load messages.' })); return; }
  const rows = data.reverse();
  const key = rows.map((r) => `${r.id}${r.deleted ? 'x' : ''}`).join(',');
  if (key === lastKey) return; lastKey = key;
  await Promise.all([...new Set(rows.map((r) => r.author_id))].map(author));
  const stick = first || nearBottom(list);
  clear(list);
  if (!rows.length) list.append(h('div', { class: 'cc-empty', text: 'No messages yet. Say hello!' }));
  rows.forEach((m) => list.append(line(m)));
  if (stick) list.scrollTop = list.scrollHeight;
}

async function add(m) {
  if (!m || m.room !== room.slug) return;
  const list = window.__chat.list; if ($(`#m-${m.id}`, list)) return;
  await author(m.author_id); const stick = nearBottom(list);
  $('.cc-empty', list)?.remove(); list.append(line(m)); lastKey = ''; if (stick) list.scrollTop = list.scrollHeight;
}

function line(m) {
  const a = profiles.get(m.author_id) || {}; const mine = m.author_id === sess.user.id; const av = avatarOf(sb, a.avatar_path);
  return h('div', { class: `cc-msg${mine ? ' mine' : ''}${m.deleted ? ' gone' : ''}`, id: `m-${m.id}` },
    av ? h('img', { class: 'cc-avatar sm', src: av, alt: '', loading: 'lazy' }) : h('span', { class: 'cc-avatar sm', 'aria-hidden': 'true' }),
    h('div', { class: 'cc-msg-main' },
      h('p', { class: 'cc-cm-meta' }, a.username ? h('a', { href: `artist.html?u=${encodeURIComponent(a.username)}`, text: a.display_name || a.username }) : (a.display_name || 'Member'), ' ', h('span', { class: 'cc-muted', title: new Date(m.created_at).toLocaleString(), text: timeAgo(m.created_at) })),
      h('p', { class: 'cc-cm-body', text: m.deleted ? '(deleted)' : m.body }),
      m.deleted ? null : h('div', { class: 'cc-cm-actions' },
        (mine || admin) ? h('button', { type: 'button', onclick: async () => { if (!confirm('Delete this message?')) return; const r = await sb.rpc('cc_delete_message', { p_id: m.id }); if (r.error) toast(errMsg(r.error), 'error'); else { lastKey = ''; refresh(false); } }, text: 'Delete' }) : null,
        !mine ? h('button', { type: 'button', onclick: () => report(m), text: 'Report' }) : null)));
}

function report(m) {
  const reason = h('textarea', { maxlength: '500', rows: '3', 'aria-label': 'Reason', required: true }); const err = h('p', { class: 'cc-error', role: 'alert' });
  const dlg = h('dialog', { class: 'cc-dialog', 'aria-label': 'Report message' },
    h('form', { method: 'dialog', class: 'cc-form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (reason.value.trim().length < 3) { err.textContent = 'Please say what is wrong.'; return; }
      const { error } = await sb.from('cc_content_reports').insert({ kind: 'message', target_id: String(m.id), reporter_id: sess.user.id, reason: reason.value.trim() });
      if (error) { err.textContent = error.code === '23505' ? 'You already reported this message.' : errMsg(error); return; }
      toast('Thanks. The SSAS team will review it.', 'ok'); dlg.close();
    } }, h('h2', { text: 'Report message' }), reason, err, h('div', { class: 'cc-actions' }, h('button', { class: 'cc-btn', type: 'submit', text: 'Send report' }), h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => dlg.close(), text: 'Cancel' }))));
  dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}

main();

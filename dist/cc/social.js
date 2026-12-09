// Likes and comments for an artwork page. All text is inserted as text nodes.
import { h, clear, toast, errMsg } from './cc.js';

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function timeAgo(iso) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  for (const [u, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
  return 'just now';
}
export const avatarOf = (sb, path) => (path ? sb.storage.from('cc-avatars').getPublicUrl(path).data.publicUrl : '');
const signInHref = () => `studio.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`;

/** ♡ Like button + public counts. */
export async function likeBox(sb, artwork, sess) {
  const box = h('div', { class: 'cc-likes' });
  const [{ data: st }, mine] = await Promise.all([
    sb.from('cc_artwork_stats').select('likes,comments').eq('artwork_id', artwork.id).maybeSingle(),
    sess ? sb.from('cc_likes').select('artwork_id').eq('artwork_id', artwork.id).maybeSingle() : { data: null },
  ]);
  let likes = Number(st?.likes || 0), liked = !!mine.data;
  const btn = h('button', { class: 'cc-btn small ghost', type: 'button', 'aria-pressed': String(liked) });
  const paint = () => { btn.textContent = `${liked ? '♥' : '♡'} ${likes}`; btn.setAttribute('aria-pressed', String(liked)); btn.setAttribute('aria-label', `${liked ? 'Unlike' : 'Like'} this artwork, ${likes} likes`); btn.classList.toggle('on', liked); };
  paint();
  btn.addEventListener('click', async () => {
    if (!sess) { location.href = signInHref(); return; }
    btn.disabled = true;
    const r = liked ? await sb.from('cc_likes').delete().eq('artwork_id', artwork.id).eq('user_id', sess.user.id)
      : await sb.from('cc_likes').insert({ artwork_id: artwork.id, user_id: sess.user.id });
    btn.disabled = false;
    if (r.error) return toast(r.error.code === '42501' ? 'Your account cannot like right now.' : errMsg(r.error), 'error');
    liked = !liked; likes += liked ? 1 : -1; paint();
  });
  box.append(btn);
  return box;
}

/** Comment thread with replies (one level), reporting and moderation. */
export function commentsBox(sb, artwork, sess, admin) {
  const root = h('section', { class: 'cc-comments', 'aria-labelledby': 'cm-h' });
  const list = h('div', { class: 'cc-cm-list', 'aria-live': 'polite' });
  const myId = sess?.user.id;

  const composer = (parent, onDone) => {
    const ta = h('textarea', { maxlength: '1000', rows: parent ? '2' : '3', placeholder: parent ? 'Write a reply…' : 'Share what you like about this artwork — be kind and specific.', 'aria-label': parent ? 'Reply' : 'Comment' });
    const count = h('small', { class: 'cc-muted', text: '0 / 1000' });
    const err = h('p', { class: 'cc-error', role: 'alert' });
    const btn = h('button', { class: 'cc-btn small', type: 'submit', text: parent ? 'Reply' : 'Post comment' });
    ta.addEventListener('input', () => { count.textContent = `${ta.value.length} / 1000`; });
    const form = h('form', { class: 'cc-cm-form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      const body = ta.value.trim(); if (!body) { err.textContent = 'Write something first.'; ta.focus(); return; }
      btn.disabled = true;
      const { error } = await sb.from('cc_comments').insert({ artwork_id: artwork.id, author_id: myId, parent_id: parent || null, body });
      btn.disabled = false;
      if (error) { err.textContent = error.code === '42501' ? 'Your account cannot comment right now (muted or restricted).' : errMsg(error); return; }
      ta.value = ''; count.textContent = '0 / 1000'; onDone?.(); load();
    } }, ta, h('div', { class: 'cc-cm-row' }, count, btn), err);
    return form;
  };

  const reportDialog = (c) => {
    const reason = h('textarea', { maxlength: '500', rows: '3', 'aria-label': 'Reason', required: true });
    const err = h('p', { class: 'cc-error', role: 'alert' });
    const dlg = h('dialog', { class: 'cc-dialog', 'aria-label': 'Report comment' },
      h('form', { method: 'dialog', class: 'cc-form', onsubmit: async (e) => {
        e.preventDefault(); err.textContent = '';
        if (reason.value.trim().length < 3) { err.textContent = 'Please say what is wrong.'; return; }
        const { error } = await sb.from('cc_content_reports').insert({ kind: 'comment', target_id: c.id, reporter_id: myId, reason: reason.value.trim() });
        if (error) { err.textContent = error.code === '23505' ? 'You already reported this comment.' : errMsg(error); return; }
        toast('Thanks. The SSAS team will review it.', 'ok'); dlg.close();
      } }, h('h2', { text: 'Report comment' }), h('p', { class: 'cc-muted', text: 'Tell us what is wrong (unkind, spam, personal information…).' }), reason, err,
        h('div', { class: 'cc-actions' }, h('button', { class: 'cc-btn', type: 'submit', text: 'Send report' }), h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => dlg.close(), text: 'Cancel' }))));
    dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  };

  const item = (c, replies) => {
    const a = c.author || {}; const mine = c.author_id === myId; const av = avatarOf(sb, a.avatar_path);
    const replyBox = h('div', { class: 'cc-cm-reply', hidden: true });
    const actions = h('div', { class: 'cc-cm-actions' },
      sess && !c.parent_id ? h('button', { type: 'button', onclick: () => { replyBox.hidden = !replyBox.hidden; if (!replyBox.hidden && !replyBox.firstChild) replyBox.append(composer(c.id, () => { replyBox.hidden = true; clear(replyBox); })); replyBox.querySelector('textarea')?.focus(); }, text: 'Reply' }) : null,
      (mine || admin) ? h('button', { type: 'button', onclick: async () => { if (!confirm('Delete this comment?')) return; const r = admin && !mine ? await sb.rpc('cc_moderate_comment', { p_id: c.id, p_action: 'delete' }) : await sb.from('cc_comments').delete().eq('id', c.id); r.error ? toast(errMsg(r.error), 'error') : load(); }, text: 'Delete' }) : null,
      sess && !mine ? h('button', { type: 'button', onclick: () => reportDialog(c), text: 'Report' }) : null,
      admin && c.status === 'visible' ? h('button', { type: 'button', onclick: async () => { const why = prompt('Reason for hiding (optional):') ; if (why === null) return; const r = await sb.rpc('cc_moderate_comment', { p_id: c.id, p_action: 'hide', p_reason: why }); r.error ? toast(errMsg(r.error), 'error') : load(); }, text: 'Hide' }) : null,
      admin && c.status === 'hidden' ? h('button', { type: 'button', onclick: async () => { const r = await sb.rpc('cc_moderate_comment', { p_id: c.id, p_action: 'unhide' }); r.error ? toast(errMsg(r.error), 'error') : load(); }, text: 'Unhide' }) : null);
    return h('article', { class: `cc-cm${c.parent_id ? ' reply' : ''}${c.status === 'hidden' ? ' hidden-c' : ''}`, id: `c-${c.id}` },
      av ? h('img', { class: 'cc-avatar sm', src: av, alt: '', loading: 'lazy' }) : h('span', { class: 'cc-avatar sm', 'aria-hidden': 'true' }),
      h('div', { class: 'cc-cm-main' },
        h('p', { class: 'cc-cm-meta' }, a.username ? h('a', { href: `artist.html?u=${encodeURIComponent(a.username)}`, text: a.display_name || a.username }) : 'Member', ' ', h('span', { class: 'cc-muted', text: timeAgo(c.created_at) })),
        c.status === 'hidden' ? h('p', { class: 'cc-muted', text: `Hidden by a moderator${c.hidden_reason ? ': ' + c.hidden_reason : ''}.` }) : null,
        h('p', { class: 'cc-cm-body', text: c.body }), actions, replyBox, replies?.length ? h('div', { class: 'cc-cm-replies' }, replies.map((r) => item(r))) : null));
  };

  async function load() {
    const { data, error } = await sb.from('cc_comments').select('id,body,parent_id,created_at,status,hidden_reason,author_id,author:cc_artist_profiles(username,display_name,avatar_path)')
      .eq('artwork_id', artwork.id).order('created_at', { ascending: true }).limit(300);
    clear(list);
    if (error) { list.append(h('p', { class: 'cc-error', text: 'Could not load comments.' })); return; }
    const tops = data.filter((c) => !c.parent_id), kids = (id) => data.filter((c) => c.parent_id === id);
    heading.textContent = `Comments (${data.filter((c) => c.status === 'visible').length})`;
    if (!tops.length) list.append(h('div', { class: 'cc-empty', text: 'No comments yet. Be the first to say something kind.' }));
    tops.forEach((c) => list.append(item(c, kids(c.id))));
  }
  const heading = h('h2', { id: 'cm-h', text: 'Comments' });
  root.append(heading,
    sess ? composer(null) : h('p', {}, h('a', { class: 'cc-btn small', href: signInHref(), text: 'Sign in to comment' })),
    h('p', { class: 'cc-muted', style: 'font-size:12px', text: 'Be kind. No personal information. Comments are reviewed by the SSAS team and can be reported.' }), list);
  load();
  return root;
}

import { API } from './config.js';
import { h } from './dom.js';

/** GET from the official public API; returns `data` or throws. */
export async function apiGet(path, { signal } = {}) {
  const res = await fetch(API + path, { signal: signal || AbortSignal.timeout(12000), headers: { Accept: 'application/json' } });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.success === false) throw Object.assign(new Error((json && json.message) || `HTTP ${res.status}`), { status: res.status, body: json });
  return json.data;
}
export async function apiPost(path, body) {
  const res = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.success === false) throw Object.assign(new Error((json && (Array.isArray(json.message) ? json.message[0] : json.message)) || `HTTP ${res.status}`), { status: res.status, body: json });
  return json.data;
}
export const imgUrl = (u) => (!u ? '' : /^https?:\/\//.test(u) ? u : API + u);
const safeHref = (u) => { try { const x = new URL(u, location.href); return ['http:', 'https:', 'mailto:', 'tel:'].includes(x.protocol) ? x.href : null; } catch { return null; } };

/* BlockNote JSON (the format the official CMS stores exhibition/program content in) → DOM */
function spans(items = []) {
  return items.map((s) => {
    if (s.type === 'link') { const href = safeHref(s.href); return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, spans(s.content)) : spans(s.content); }
    let n = document.createTextNode(s.text ?? '');
    const st = s.styles || {};
    for (const [flag, tag] of [['code', 'code'], ['strike', 's'], ['underline', 'u'], ['italic', 'em'], ['bold', 'strong']]) if (st[flag]) n = h(tag, {}, n);
    return n;
  });
}
export function renderBlocks(blocks = []) {
  const root = h('div', { class: 's-prose' });
  let list = null, listType = null;
  for (const b of blocks) {
    const align = b.props?.textAlignment && b.props.textAlignment !== 'left' ? `text-align:${b.props.textAlignment}` : null;
    const isLi = b.type === 'bulletListItem' || b.type === 'numberedListItem';
    if (!isLi) { list = null; listType = null; }
    switch (b.type) {
      case 'paragraph': if (b.content?.length) root.append(h('p', { style: align }, spans(b.content))); break;
      case 'heading': root.append(h(`h${Math.min(4, Math.max(2, (b.props?.level || 2) + 1))}`, { style: align }, spans(b.content))); break;
      case 'quote': root.append(h('blockquote', {}, spans(b.content))); break;
      case 'bulletListItem': case 'numberedListItem': {
        const want = b.type === 'bulletListItem' ? 'ul' : 'ol';
        if (!list || listType !== want) { list = h(want, {}); listType = want; root.append(list); }
        list.append(h('li', {}, spans(b.content))); break;
      }
      case 'image': {
        const src = imgUrl(b.props?.url); if (!src) break;
        const w = b.props?.previewWidth;
        root.append(h('figure', { class: 's-figure', style: w ? `max-width:${Math.min(w, 960)}px` : null },
          h('img', { src, alt: b.props?.caption || b.props?.name || '', loading: 'lazy' }), b.props?.caption ? h('figcaption', { text: b.props.caption }) : null));
        break;
      }
      case 'video': { const src = safeHref(b.props?.url); if (src) root.append(h('p', {}, h('a', { href: src, target: '_blank', rel: 'noopener noreferrer', text: b.props?.name || src }))); break; }
      default: if (b.content?.length) root.append(h('p', {}, spans(b.content)));
    }
  }
  return root;
}

// Shared header (real SSAS navigation + Creative Canvas), search, footer, accessibility widget.
import { h, $, clear } from './dom.js';
import { t, getLang, setLang } from './i18n.js';
import { apiGet } from './api.js';

const NAV = [
  { key: 'exhibitions', href: '/exhibitions-and-programs/' },
  { key: 'visit', sub: 'visitSub', items: [['visit', '/visit/'], ['plan', '/visit/plan/'], ['library', '/visit/library/'], ['accessibility', '/visit/accessibility/']] },
  { key: 'facilities', sub: 'facilitiesSub', items: [['kopiSelasar', '/facilities/kopi-selasar/'], ['shop', '/facilities/shop/'], ['library', '/facilities/library/']] },
  { key: 'about', sub: 'aboutSub', items: [['history', '/about/history/'], ['team', '/about/team/']] },
  { key: 'join', sub: 'joinSub', items: [['support', '/join/support/'], ['internship', '/join/internship/'], ['volunteer', '/join/volunteer/'], ['host', '/join/host/']] },
];
const path = () => location.pathname.replace(/index\.html$/, '');
const isHere = (href) => path() === href || (href !== '/' && path().startsWith(href));
const brandLogo = () => h('img', { class: 'cc-logo', src: '/assets/ssas-logo.png', alt: 'SSAS' });

export function mountChrome() {
  const lang = getLang();
  const items = NAV.map((n) => {
    if (!n.items) return h('a', { href: n.href, 'aria-current': isHere(n.href) ? 'page' : null, text: t(`navigation.${n.key}`) });
    const open = n.items.some(([, href]) => isHere(href));
    const btn = h('button', { type: 'button', class: 's-dd-btn', 'aria-expanded': 'false', 'aria-haspopup': 'true', 'data-active': open ? '1' : null }, t(`navigation.${n.key}`), ' ', h('span', { 'aria-hidden': 'true', text: '▾' }));
    const dd = h('div', { class: 's-dd' }, btn, h('ul', { class: 's-sub' }, n.items.map(([k, href]) => h('li', {}, h('a', { href, 'aria-current': path() === href ? 'page' : null, text: t(`navigation.${n.sub}.${k}`) })))));
    btn.addEventListener('click', () => { const o = btn.getAttribute('aria-expanded') === 'true'; document.querySelectorAll('.s-dd-btn').forEach((b) => b.setAttribute('aria-expanded', 'false')); btn.setAttribute('aria-expanded', String(!o)); });
    return dd;
  });
  const nav = h('nav', { id: 'cc-menu', 'aria-label': 'Menu' }, items,
    h('a', { class: 'cc-btn small neon s-canvas', href: '/creative-canvas.html' }, 'Creative Canvas ', h('span', { 'aria-hidden': 'true', text: '✳' })));
  const toggle = h('button', { class: 'cc-menu', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'cc-menu', text: '☰' });
  toggle.addEventListener('click', () => { const o = nav.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(o)); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.s-dd')) document.querySelectorAll('.s-dd-btn').forEach((b) => b.setAttribute('aria-expanded', 'false')); });
  const searchBtn = h('button', { class: 's-icon', type: 'button', 'aria-label': t('search.triggerLabel'), onclick: openSearch, text: '⌕' });
  const langBtn = h('button', { class: 's-icon s-lang', type: 'button', title: lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia', onclick: () => setLang(lang === 'id' ? 'en' : 'id'), text: lang === 'id' ? 'EN' : 'ID' });
  $('#cc-header')?.replaceWith(h('header', { class: 'cc-nav s-nav', id: 'cc-header' },
    h('a', { class: 'cc-brand', href: '/', 'aria-label': t('footer.title') }, brandLogo(), h('span', {}, 'selasar', h('small', { text: 'SUNARYO ART SPACE' }))),
    nav, h('div', { class: 's-tools' }, searchBtn, langBtn, toggle)));

  // The official footer lists "Tuesday - Monday", which contradicts the Visit page (Tue–Sun); we follow the Visit page.
  const days = lang === 'en' ? 'Tuesday – Sunday' : 'Selasa – Minggu';
  $('#cc-footer')?.replaceWith(h('footer', { class: 'cc-footer', id: 'cc-footer' },
    h('div', { class: 'cc-footer-top' },
      h('a', { class: 'cc-brand', href: '/' }, brandLogo(), h('span', {}, 'selasar', h('small', { text: 'SUNARYO ART SPACE' }))),
      h('address', { class: 's-addr' }, h('strong', { text: t('footer.title') }), h('br'), t('footer.address'), h('br'),
        h('a', { href: 'tel:+62222507939', text: '(+62) 22 250 7939' }), ' · ', h('a', { href: 'tel:+62222516508', text: '(+62) 22 251 6508' }), h('br'),
        h('a', { href: 'mailto:selasarsunaryo@gmail.com', text: 'selasarsunaryo@gmail.com' })),
      h('div', { class: 's-hours' }, h('strong', { text: t('footer.operationalHour') }), h('br'), `${days} · ${t('footer.hours')}`, h('br'), t('footer.closedNote'))),
    h('div', { class: 'cc-footer-word', 'aria-hidden': 'true' }, 'stay curious', h('span', { text: '✳' })),
    h('div', { class: 'cc-footer-bottom' },
      h('p', {}, h('a', { href: '/about/history/', text: t('footer.links.about') }), ' · ', h('a', { href: '/visit/', text: t('footer.links.join') }), ' · ', h('a', { href: '/join/host/', text: t('footer.links.hostEvent') }), ' · ', h('a', { href: '/creative-canvas.html', text: 'Creative Canvas' }), ' · ', h('a', { href: '/community.html', text: 'Community' })),
      h('p', {}, lang === 'en' ? 'Content and photography: ' : 'Konten & foto: ', h('a', { href: 'https://selasarsunaryo.org', target: '_blank', rel: 'noopener', text: 'selasarsunaryo.org ↗' })))));
  accessibilityWidget();
  effects();
}

/* ---------------- search ---------------- */
let dlg;
function openSearch() {
  if (!dlg) {
    const input = h('input', { type: 'search', id: 's-q', placeholder: t('search.placeholder'), autocomplete: 'off', 'aria-label': t('search.title') });
    const out = h('div', { class: 's-results', 'aria-live': 'polite' }, h('p', { class: 'cc-muted', text: t('search.hint') }));
    let timer, ctl;
    const run = async () => {
      const q = input.value.trim(); ctl?.abort();
      if (q.length < 2) { clear(out).append(h('p', { class: 'cc-muted', text: t('search.hint') })); return; }
      clear(out).append(h('p', { class: 'cc-muted', text: t('search.loading') })); ctl = new AbortController();
      try {
        const d = await apiGet(`/search?q=${encodeURIComponent(q)}&limit=5`, { signal: ctl.signal });
        clear(out);
        const sec = (title, list, base) => list?.length ? h('section', {}, h('h3', { text: title }), h('ul', {}, list.map((i) => h('li', {}, h('a', { href: `${base}?slug=${encodeURIComponent(i.slug)}`, text: i.title }))))) : null;
        const a = sec(t('search.sections.exhibitions'), d.pamerans?.items, '/pamerans/view/'), b = sec(t('search.sections.programs'), d.programs?.items, '/programs/view/');
        if (!a && !b) out.append(h('p', { class: 'cc-muted', text: t('search.empty', { query: q }) })); else out.append(a, b);
      } catch (e) { if (e.name !== 'AbortError') clear(out).append(h('p', { class: 'cc-error', text: t('search.errors.generic') })); }
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
    dlg = h('dialog', { class: 'cc-dialog s-search', 'aria-label': t('search.title') },
      h('h2', { text: t('search.title') }), input, out, h('button', { class: 'cc-btn ghost small', type: 'button', onclick: () => dlg.close(), text: t('search.closeLabel') }));
    document.body.append(dlg);
    document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); } });
  }
  dlg.showModal(); $('#s-q', dlg).focus();
}

/* ---------------- accessibility widget ---------------- */
function accessibilityWidget() {
  const store = (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } };
  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  let zoom = +read('ssas_zoom') || 1, hc = read('ssas_hc') === '1';
  const apply = () => { document.body.style.zoom = zoom === 1 ? '' : String(zoom); document.documentElement.toggleAttribute('data-hc', hc); store('ssas_zoom', zoom === 1 ? undefined : zoom); store('ssas_hc', hc ? '1' : undefined); };
  apply();
  const panel = h('div', { class: 's-a11y-panel', id: 's-a11y-panel', hidden: true, role: 'group', 'aria-label': t('accessibility.widget.triggerLabel') },
    h('button', { type: 'button', onclick: () => { zoom = Math.min(1.3, +(zoom + 0.1).toFixed(1)); apply(); }, 'aria-label': 'A+', text: 'A+' }),
    h('button', { type: 'button', onclick: () => { zoom = Math.max(0.9, +(zoom - 0.1).toFixed(1)); apply(); }, 'aria-label': 'A−', text: 'A−' }),
    h('button', { type: 'button', 'aria-pressed': String(hc), 'aria-label': 'Contrast', onclick: (e) => { hc = !hc; e.currentTarget.setAttribute('aria-pressed', String(hc)); apply(); }, text: '◐' }),
    h('button', { type: 'button', 'aria-label': 'Reset', onclick: () => { zoom = 1; hc = false; apply(); }, text: '↺' }));
  const trig = h('button', { class: 's-a11y', type: 'button', 'aria-label': t('accessibility.widget.triggerLabel'), 'aria-expanded': 'false', 'aria-controls': 's-a11y-panel', text: '♿' });
  trig.addEventListener('click', () => { panel.hidden = !panel.hidden; trig.setAttribute('aria-expanded', String(!panel.hidden)); });
  document.body.append(h('div', { class: 's-a11y-wrap' }, panel, trig));
  const skip = $('.cc-skip'); if (skip) skip.textContent = t('accessibility.widget.skipToContent');
}

function effects() {
  const bar = h('div', { class: 'cc-progress', 'aria-hidden': 'true' }); document.body.prepend(bar);
  addEventListener('scroll', () => { const max = document.documentElement.scrollHeight - innerHeight; bar.style.width = `${max > 0 ? (scrollY / max) * 100 : 0}%`; }, { passive: true });
  revealAll();
}
export function revealAll() {
  const items = document.querySelectorAll('[data-reveal]:not(.in)');
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { items.forEach((i) => i.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.1 });
  items.forEach((i) => io.observe(i));
}

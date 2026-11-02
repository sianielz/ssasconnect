// Page renderers for the public Selasar Sunaryo site. Copy comes from /i18n (official locale files).
import { h, $, clear } from './dom.js';
import { loadI18n, t, tObj, getLang, fmtDate, fmtRange, fmtMoney } from './i18n.js';
import { mountChrome, revealAll } from './chrome.js';
import { apiGet, imgUrl, renderBlocks } from './api.js';
import { OFFICIAL, LIVE_SUBMISSIONS } from './config.js';
import { buildForm, field, fail, resetErrors, firstInvalid, text, select, V, L, demoBanner, submitRequest, isoToday } from './forms.js';
import { TEAM } from './team.js';

const ADDRESS = () => t('footer.address');
const MAPS = () => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Selasar Sunaryo Art Space, ' + ADDRESS())}`;
const reveal = (n) => { n.setAttribute('data-reveal', ''); return n; };

/* ---------- layout helpers ---------- */
function hero({ crumb, title, lead }) {
  return h('section', { class: 's-page-hero' }, h('div', { class: 'cc-mesh', 'aria-hidden': 'true', style: 'opacity:.35' }),
    crumb ? h('p', { class: 's-crumb' }, crumb.map((c, i) => [i ? ' / ' : '', c.href ? h('a', { href: c.href, text: c.text }) : c.text])) : null,
    h('h1', { text: title }), lead ? h('p', { class: 's-lead', text: lead }) : null);
}
const body = (...kids) => h('div', { class: 's-body' }, ...kids);
const media = (src, alt) => h('div', { class: 's-media' }, h('img', { src, alt, loading: 'lazy' }));
const cta = (href, label, cls = 'neon') => h('a', { class: `cc-btn ${cls}`, href }, label, ' ', h('span', { 'aria-hidden': 'true', text: '↗' }));
const paras = (...keys) => keys.map((k) => h('p', { text: t(k) }));
const crumbs = (...c) => [{ href: '/', text: t('navigation.home') }, ...c];

/* ---------- exhibition / program cards ---------- */
const today = () => new Date();
const isOngoing = (p) => p.startDate && p.endDate && new Date(p.startDate) <= today() && today() <= new Date(p.endDate + (p.endDate.length <= 10 ? 'T23:59:59' : ''));
function card(item, kind) {
  const href = `/${kind}/view/?slug=${encodeURIComponent(item.slug)}`;
  const date = kind === 'pamerans' ? fmtRange(item.startDate, item.endDate) : fmtDate(item.date);
  const badge = kind === 'pamerans' && isOngoing(item) ? t('page.exhibitionsAndPrograms.ongoing.badge') : null;
  const cover = imgUrl(item.coverImage?.url);
  return h('article', { class: 'cc-art' },
    h('a', { class: 'cc-art-img', href, 'aria-label': item.title }, badge ? h('span', { class: 'cc-art-badge', text: badge }) : null,
      cover ? h('img', { src: cover, alt: '', loading: 'lazy' }) : h('div', { style: 'aspect-ratio:4/3;display:grid;place-items:center;font:60px Arial;color:#6b38dc', text: '✳' })),
    h('div', { class: 'cc-art-meta' }, h('h3', {}, h('a', { href, text: item.title })), h('p', { class: 'cc-muted', text: `${date}${item.room ? ' · ' + item.room : ''}` }),
      item.description ? h('p', { class: 's-excerpt', text: item.description }) : null));
}
async function list(kind, { limit = 50 } = {}) {
  const out = []; let page = 1, more = true;
  while (more && page <= 5) { const d = await apiGet(`/${kind}?page=${page}&limit=${limit}`); out.push(...d.items); more = d.meta?.hasNext; page++; }
  return out;
}
function listBox(kind, loader) {
  const box = h('div', { class: 'cc-loading', text: t('common.loading') });
  loader().then((items) => {
    clear(box).className = '';
    if (!items.length) box.append(h('div', { class: 'cc-empty', text: L('Belum ada data untuk ditampilkan.', 'Nothing to show yet.') }));
    else box.append(h('div', { class: 's-list' }, items.map((i) => card(i, kind))));
    revealAll();
  }).catch(() => { clear(box).className = ''; box.append(h('p', { class: 'cc-error', text: t('errors.generic') !== 'errors.generic' ? t('errors.generic') : t('common.error') })); });
  return box;
}

/* =============================== HOME =============================== */
function home() {
  const ongoing = h('div', { class: 'cc-loading', text: t('common.loading') });
  list('pamerans', { limit: 12 }).then((items) => {
    clear(ongoing).className = '';
    const on = items.filter(isOngoing); const show = (on.length ? on : items).slice(0, 3);
    if (!show.length) { ongoing.closest('section')?.remove(); return; }
    ongoing.append(h('div', { class: 's-list' }, show.map((i) => card(i, 'pamerans')))); revealAll();
  }).catch(() => ongoing.closest('section')?.remove());
  return [
    h('section', { class: 'h-hero' }, h('div', { class: 'cc-mesh', 'aria-hidden': 'true' }),
      h('div', { class: 'h-copy' }, h('span', { class: 'cc-hero-tag', text: t('page.home.hero.description').toUpperCase() }),
        h('h1', {}, 'Selasar', h('br'), 'Sunaryo ', h('span', { class: 'cc-fun', text: 'Art Space' })),
        h('p', { class: 'h-sub', text: t('page.home.hero.subtitle') }), h('p', { text: t('page.home.hero.description') }),
        h('div', { class: 'cc-hero-actions' }, cta('/visit/plan/', t('navigation.visitSub.plan')), h('a', { class: 'cc-link', href: '/exhibitions-and-programs/', text: t('navigation.exhibitions') }))),
      h('div', { class: 'h-photo' }, h('img', { src: '/assets/hero.jpg', alt: t('page.exhibitionsAndPrograms.imageAlt') }), h('div', { class: 'cc-sticker', 'aria-hidden': 'true' }, h('span', { text: 'SINCE' }), h('b', { text: '98' })))),
    h('div', { class: 'cc-marquee', 'aria-hidden': 'true' }, h('div', {}, [0, 1].map(() => h('span', {}, 'SELASAR SUNARYO ART SPACE ', h('i', { text: '✳' }), ' BANDUNG ', h('i', { text: '✳' }), ' ' + t('page.exhibitionsAndPrograms.exhibitionsHeading').toUpperCase() + ' ', h('i', { text: '✳' }), ' ' + t('page.exhibitionsAndPrograms.programsHeading').toUpperCase() + ' ', h('i', { text: '✳' }), ' SINCE 1998 ', h('i', { text: '✳' }))))),
    h('section', { class: 'h-ongoing' }, reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: t('page.home.ongoing.badge') }), h('h2', { style: 'font-size:clamp(36px,5vw,70px);letter-spacing:-.06em;margin:10px 0 0', text: t('page.exhibitionsAndPrograms.exhibitionsHeading') }))), ongoing),
    h('section', { class: 'h-sec' }, h('div', { class: 's-cols' },
      reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: 'SSAS' }), h('h2', { text: t('page.home.about.title') }), h('p', { text: t('page.home.about.description') }), h('p', {}, cta('/about/history/', t('page.home.about.button'))))),
      reveal(media('/assets/about.jpg', t('page.home.about.title'))))),
    h('section', { class: 'h-sec', style: 'background:linear-gradient(130deg,#eaddff,#ffd3e6);border-radius:70px;margin:0 2%' }, reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: t('navigation.exhibitions') }), h('h2', { text: t('page.home.exhibition.title') + ' & ' + t('page.home.exhibition.programs') }))),
      h('div', { class: 's-tiles' },
        reveal(h('a', { class: 's-tile', href: '/pamerans/' }, h('span', { style: 'font:800 22px Manrope;align-self:flex-start', text: t('page.exhibitionsAndPrograms.exhibitionsHeading') }), h('span', { text: '↗' }))),
        reveal(h('a', { class: 's-tile', href: '/programs/' }, h('span', { style: 'font:800 22px Manrope;align-self:flex-start', text: t('page.exhibitionsAndPrograms.programsHeading') }), h('span', { text: '↗' })))),
      h('p', { text: t('page.exhibitionsAndPrograms.exhibitionsDesc') }), h('p', {}, cta('/exhibitions-and-programs/', t('page.home.exhibition.button')))),
    h('section', { class: 'h-sec' }, h('div', { class: 's-cols rev' },
      reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: t('navigation.visit') }), h('h2', { text: t('page.home.visit.title') }), paras('page.home.visit.description1', 'page.home.visit.description2'), h('p', {}, cta('/visit/', t('page.home.visit.button'))))),
      reveal(media('/assets/visit.jpg', t('page.home.visit.title'))))),
    h('section', { class: 'h-sec' }, h('div', { class: 's-cols' },
      reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: t('navigation.facilities') }), h('h2', { text: t('page.home.library.title') }), h('p', { text: t('page.home.library.description') }), h('p', {}, cta('/facilities/library/', t('page.home.library.button'))))),
      reveal(media('/assets/library.jpg', t('page.home.library.title'))))),
    h('section', { class: 'h-sec' }, h('div', { class: 's-cols rev' },
      reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: t('navigation.facilities') }), h('h2', { text: t('page.home.shop.title') }), h('p', { text: t('page.home.shop.description') }), h('p', {}, cta('/facilities/shop/', t('page.home.shop.button'))))),
      reveal(media('/assets/shop.jpg', t('page.home.shop.title'))))),
    h('section', { class: 'h-extra' }, reveal(h('div', {}, h('span', { class: 'cc-eyebrow', text: L('Baru · tambahan', 'New · extras') }),
      h('h2', {}, 'SSAS ', h('em', { text: 'Creative Canvas' })),
      h('p', { style: 'max-width:56ch;margin-top:18px', text: L('Ruang tambahan untuk komunitas: kirim karya orisinalmu, pilih Art of the Week lewat voting, dan lihat pemenangnya di Virtual Easel 3D.', 'A community add-on: submit your original artwork, vote for the Art of the Week, and see the winner on a 3D Virtual Easel.') }),
      h('div', { class: 'row' }, cta('/creative-canvas.html', L('Buka Creative Canvas', 'Open Creative Canvas')), h('a', { class: 'cc-btn ghost', href: '/playground.html', text: L('Playground interaktif', 'Interactive playground') }))))),
  ];
}

/* ===================== EXHIBITIONS & PROGRAMS ===================== */
function exhibitions() {
  const p = 'page.exhibitionsAndPrograms';
  return [hero({ crumb: crumbs({ text: t(`${p}.title`) }), title: t(`${p}.title`) }),
    body(h('div', { class: 's-media', style: 'margin-bottom:50px' }, h('img', { src: '/assets/exhibition.jpg', alt: t(`${p}.imageAlt`) })),
      reveal(h('div', {}, h('h2', { text: t(`${p}.exhibitionsHeading`) }), h('p', { text: t(`${p}.exhibitionsDesc`) }))),
      listBox('pamerans', () => list('pamerans')), h('p', {}, cta('/pamerans/', t('page.related.ctaExhibitions'), 'ghost')),
      h('div', { style: 'height:60px' }),
      reveal(h('div', {}, h('h2', { text: t(`${p}.programsHeading`) }), h('p', { text: t(`${p}.programsDesc`) }))),
      listBox('programs', () => list('programs')), h('p', {}, cta('/programs/', t('page.related.ctaPrograms'), 'ghost')))];
}
const listPage = (kind) => () => [hero({ crumb: crumbs({ href: '/exhibitions-and-programs/', text: t('navigation.exhibitions') }, { text: t(`page.exhibitionsAndPrograms.${kind === 'pamerans' ? 'exhibitionsHeading' : 'programsHeading'}`) }), title: t(`page.exhibitionsAndPrograms.${kind === 'pamerans' ? 'exhibitionsHeading' : 'programsHeading'}`), lead: t(`page.exhibitionsAndPrograms.${kind === 'pamerans' ? 'exhibitionsDesc' : 'programsDesc'}`) }), body(listBox(kind, () => list(kind)))];

function detail(kind) {
  const ns = kind === 'pamerans' ? 'page.pameranDetail' : 'page.programDetail';
  const slug = new URLSearchParams(location.search).get('slug') || location.pathname.split('/').filter(Boolean).pop();
  const box = h('div', { class: 'cc-loading', text: t('common.loading') });
  apiGet(`/${kind}/${encodeURIComponent(slug)}`).then(async (it) => {
    document.title = `${it.title} | Selasar Sunaryo Art Space`;
    const cover = imgUrl(it.coverImage?.url);
    const otherKind = kind === 'pamerans' ? 'programs' : 'pamerans';
    clear(box).className = '';
    box.append(h('a', { class: 's-back', href: kind === 'pamerans' ? '/pamerans/' : '/programs/' }, '← ', t(`${ns}.back`)),
      h('span', { class: 'cc-eyebrow', text: t(`${ns}.kicker`) }),
      h('h1', { style: 'font-size:clamp(38px,6vw,84px);letter-spacing:-.06em;margin:10px 0 14px;max-width:18ch', text: it.title }),
      h('div', { class: 's-meta' }, h('span', { class: 's-chip', text: kind === 'pamerans' ? fmtRange(it.startDate, it.endDate) : fmtDate(it.date) }), h('span', { class: 's-chip plain', text: `${t(`${ns}.room`)}: ${it.room || t(`${ns}.defaultRoom`)}` }),
        it.status && it.status !== 'PUBLISHED' ? h('span', { class: 's-chip plain', text: t(`${ns}.status.${it.status}`) }) : null),
      cover ? h('div', { class: 's-media', style: 'margin:30px 0' }, h('img', { src: cover, alt: it.title })) : null,
      it.description ? h('div', { class: 's-narrow' }, h('h2', { style: 'font-size:28px', text: t(`${ns}.description`) }), h('p', { text: it.description })) : null,
      Array.isArray(it.content) && it.content.length ? renderBlocks(it.content) : null);
    try {
      const rel = (await apiGet(`/${otherKind}?page=1&limit=4`)).items.filter((x) => x.slug !== it.slug).slice(0, 3);
      if (rel.length) box.append(h('div', { style: 'margin-top:60px' }, h('h2', { style: 'font-size:clamp(30px,4vw,52px)', text: t(`page.related.${otherKind === 'programs' ? 'programs' : 'exhibitions'}`) }),
        h('div', { class: 's-list' }, rel.map((x) => card(x, otherKind))), cta(`/${otherKind}/`, t(`page.related.${otherKind === 'programs' ? 'ctaPrograms' : 'ctaExhibitions'}`), 'ghost')));
    } catch { /* related is optional */ }
    revealAll();
  }).catch(() => { clear(box).className = ''; box.append(h('div', { class: 'cc-empty' }, h('p', { text: t(`${ns}.notFound`) }), h('p', {}, cta(kind === 'pamerans' ? '/pamerans/' : '/programs/', t(`${ns}.back`), 'ghost')))); });
  return [h('div', { style: 'height:110px' }), body(box)];
}

/* ============================== VISIT ============================== */
const visit = () => [hero({ crumb: crumbs({ text: t('navigation.visit') }), title: t('page.visit.title'), lead: t('page.visit.heading') }),
  body(h('div', { class: 's-cols' }, reveal(h('div', {}, h('ul', { class: 's-ticks' }, ['info1', 'info2', 'info3'].map((k) => h('li', { text: t(`page.visit.${k}`) }))),
    h('div', { class: 's-tiles' }, h('a', { class: 's-tile', href: '/visit/location/' }, t('page.visit.location'), h('span', { text: '→' })), h('a', { class: 's-tile', href: '/visit/tips/' }, t('page.visit.tips'), h('span', { text: '→' })), h('a', { class: 's-tile', href: '/visit/plan/' }, t('navigation.visitSub.plan'), h('span', { text: '→' }))))),
    reveal(media('/assets/visit.jpg', 'Selasar Sunaryo Art Space'))))];
const location_ = () => [hero({ crumb: crumbs({ href: '/visit/', text: t('navigation.visit') }, { text: t('page.location.title') }), title: t('page.location.title'), lead: t('page.location.description') }),
  body(h('div', { class: 's-narrow' }, h('address', { style: 'font-style:normal;font:700 22px/1.5 Manrope;letter-spacing:-.5px', text: ADDRESS() }),
    h('p', { style: 'margin-top:18px' }, cta(MAPS(), 'Google Maps')),
    h('div', { class: 's-tiles' }, ['transportOnline', 'transportTaxi', 'transportVehicle'].map((k) => h('div', { class: 's-tile', style: 'cursor:default' }, t(`page.location.${k}`), h('span', { style: 'font:600 13px/1.5 "DM Sans"', text: ADDRESS() }))))))];
const tips = () => [hero({ crumb: crumbs({ href: '/visit/', text: t('navigation.visit') }, { text: t('page.visit.tips') }), title: t('page.visit.tips'), lead: t('page.tips.intro') }),
  body(h('div', { class: 's-narrow' }, h('h2', { text: t('page.tips.sectionTitle') }), h('ul', { class: 's-ticks' }, [1, 2, 3, 4, 5].map((n) => h('li', { text: t(`page.tips.rule${n}`) })))))];
const plan = () => [hero({ crumb: crumbs({ text: t('page.plan.title') }), title: t('page.plan.title') }),
  body(h('div', { class: 's-narrow' }, h('ul', { class: 's-ticks' }, ['info1', 'info2', 'info3'].map((k) => h('li', { text: t(`page.plan.${k}`) })))),
    h('div', { class: 's-tiles' }, [['groupVisit', '/visit/plan/group/'], ['personalVisit', '/visit/plan/personal/'], ['educationalVisit', '/visit/plan/educational/'], ['library', '/visit/library/'], ['checkTicket', '/tickets/check/']].map(([k, href]) => h('a', { class: 's-tile', href }, t(`page.plan.links.${k}`), h('span', { text: '→' })))))];

/* ======================= REQUEST FORMS (group / educational / library) ======================= */
const SLOTS = ['10:00 - 11:00', '11:00 - 12:00', '13:00 - 14:00', '14:00 - 15:00', '15:00 - 16:00'];
function visitForm(kind) {
  const ns = kind === 'GROUP' ? 'page.groupVisit' : 'page.educationalVisit';
  const guests = kind === 'GROUP' ? { '15 - 30': 30, '31 - 50': 50, '51 - 100': 100, '> 100': 150 } : { '1 - 15': 15, '16 - 30': 30, '31 - 50': 50, '51 - 100': 100, '> 100': 150 };
  const eo = tObj(`${ns}.form.entityOptions`);
  const f = (id, label, control, validate, hint) => ({ id, label, control, validate, hint });
  const fields = [
    f('groupName', t(`${ns}.form.groupName`), text('groupName'), (v) => V.req(v) || V.max(255)(v)),
    f('entity', t(`${ns}.form.entity`), select('entity', Object.values(eo)), (v) => V.req(v) ? L('Entitas wajib dipilih.', 'Please choose an entity.') : ''),
    f('numberOfGuest', t(`${ns}.form.numberOfGuest`), select('numberOfGuest', Object.keys(guests)), (v) => V.req(v) ? L('Jumlah tamu wajib dipilih.', 'Please choose the number of guests.') : ''),
    f('visitDate', t(`${ns}.form.visitDate`), h('input', { id: 'visitDate', type: 'date', min: isoToday() }), V.futureDate),
    f('visitTime', t(`${ns}.form.visitTime`), select('visitTime', SLOTS), (v) => V.req(v) ? L('Waktu kunjungan wajib dipilih.', 'Please choose a time.') : ''),
    f('contactDetails', t(`${ns}.form.contactDetails`), text('contactDetails'), (v) => V.req(v) || V.max(255)(v)),
    f('phoneNumber', t(`${ns}.form.phoneNumber`), h('input', { id: 'phoneNumber', type: 'tel', autocomplete: 'tel' }), V.phone),
    f('emailAddress', t(`${ns}.form.emailAddress`), h('input', { id: 'emailAddress', type: 'email', autocomplete: 'email' }), V.email),
    f('letterFile', t(`${ns}.form.letterFile`), h('input', { id: 'letterFile', type: 'file', accept: '.pdf,.doc,.docx' }), V.file, 'PDF, DOC, DOCX · max 5 MB'),
  ];
  const form = buildForm({ fields, agreeLabel: t(`${ns}.form.agreement`), errorKey: `${ns}.form`, successTitle: t(`${ns}.form.successTitle`), successMessage: t(`${ns}.form.successMessage`),
    send: (v) => submitRequest('/public/visit-requests', { type: kind, name: v.groupName, entity: v.entity, guestCount: guests[v.numberOfGuest], visitDate: v.visitDate, plannedTime: v.visitTime, contactName: v.contactDetails, phoneNumber: v.phoneNumber, email: v.emailAddress }) });
  return [hero({ crumb: crumbs({ href: '/visit/plan/', text: t('page.plan.title') }, { text: t(`${ns}.formTitle`) }), title: t(`${ns}.formTitle`), lead: t(`${ns}.description`) }),
    body(h('div', { class: 'f-wrap' }, h('div', { class: 'f-card' }, h('h2', { text: t(`${ns}.formTitle`) }), demoBanner(), form)))];
}
function libraryForm() {
  const ns = 'page.libraryResearch'; const io = tObj(`${ns}.form.institutionOptions`), po = tObj(`${ns}.form.purposeOptions`);
  const INST = { school: 'SCHOOL', university: 'UNIVERSITY', research: 'RESEARCH_INSTITUTION', independent: 'INDEPENDENT_RESEARCHER', other: 'OTHER' };
  const PUR = { academic: 'ACADEMIC', thesis: 'THESIS', professional: 'PROFESSIONAL', personal: 'PERSONAL', other: 'OTHER' };
  const f = (id, label, control, validate, hint) => ({ id, label, control, validate, hint });
  const need = (msg) => (v) => (V.req(v) ? msg : '');
  const fields = [
    f('fullName', t(`${ns}.form.fullName`), text('fullName'), (v) => V.req(v) || V.max(255)(v)),
    f('institution', t(`${ns}.form.institution`), select('institution', Object.entries(io).map(([k, label]) => ({ value: INST[k], label }))), need(L('Institusi wajib dipilih.', 'Please choose an institution.'))),
    f('fieldOfResearch', t(`${ns}.form.fieldOfResearch`), text('fieldOfResearch'), (v) => V.req(v) || V.max(255)(v)),
    f('purposeOfResearch', t(`${ns}.form.purposeOfResearch`), select('purposeOfResearch', Object.entries(po).map(([k, label]) => ({ value: PUR[k], label }))), need(L('Tujuan penelitian wajib dipilih.', 'Please choose a purpose.'))),
    f('contactDetails', t(`${ns}.form.contactDetails`), text('contactDetails'), (v) => V.req(v) || V.max(255)(v)),
    f('phoneNumber', t(`${ns}.form.phoneNumber`), h('input', { id: 'phoneNumber', type: 'tel', autocomplete: 'tel' }), V.phone),
    f('emailAddress', t(`${ns}.form.emailAddress`), h('input', { id: 'emailAddress', type: 'email', autocomplete: 'email' }), V.email),
    f('letterFile', t(`${ns}.form.requestLetter`), h('input', { id: 'letterFile', type: 'file', accept: '.pdf,.doc,.docx' }), V.file, 'PDF, DOC, DOCX · max 5 MB'),
  ];
  const form = buildForm({ fields, agreeLabel: t(`${ns}.form.agreement`), errorKey: `${ns}.form`, successTitle: t(`${ns}.form.successTitle`), successMessage: t(`${ns}.form.successMessage`),
    send: (v) => submitRequest('/public/library-requests', { fullName: v.fullName, institution: v.institution, fieldOfResearch: v.fieldOfResearch, purposeOfResearch: v.purposeOfResearch, contactName: v.contactDetails, phoneNumber: v.phoneNumber, email: v.emailAddress }) });
  return [hero({ crumb: crumbs({ href: '/visit/plan/', text: t('page.plan.title') }, { text: t(`${ns}.formTitle`) }), title: t(`${ns}.formTitle`), lead: t(`${ns}.description`) }),
    body(h('div', { class: 'f-wrap' }, h('div', { class: 'f-card' }, h('h2', { text: t(`${ns}.formTitle`) }), demoBanner(), form)))];
}

/* ========================= PERSONAL VISIT (tickets) ========================= */
function personal() {
  const ns = 'page.personalVisit'; const st = { qty: 0, unit: 0, name: '', date: '' };
  const root = h('div', { class: 'f-wrap' });
  const officialLink = (label) => h('a', { class: 'cc-btn neon', href: `${OFFICIAL}/visit/plan/personal`, target: '_blank', rel: 'noopener' }, label, ' ', h('span', { text: '↗' }));
  const step1 = () => {
    const name = text('pName'), email = h('input', { id: 'pEmail', type: 'email', autocomplete: 'email' }), phone = h('input', { id: 'pPhone', type: 'tel', autocomplete: 'tel' });
    const date = h('input', { id: 'pDate', type: 'date', min: isoToday() }); const priceBox = h('p', { class: 't-price', 'aria-live': 'polite' });
    const out = h('output', { for: 'pDate', text: String(st.qty) });
    const setQty = (d) => { st.qty = Math.max(0, st.qty + d); out.textContent = String(st.qty); };
    date.addEventListener('change', async () => {
      st.unit = 0; priceBox.textContent = ''; if (V.futureDate(date.value)) return;
      priceBox.textContent = t('common.loading');
      try { const d = await apiGet(`/public/tickets/check-price?date=${date.value}`); st.unit = d.unitPrice || 0; priceBox.textContent = `${t(`${ns}.form.ticketGeneral`)}: ${fmtMoney(st.unit)}`; }
      catch { priceBox.textContent = L('Gagal mendapatkan harga tiket untuk tanggal ini.', 'Could not get the ticket price for this date.'); }
    });
    const status = h('p', { class: 'cc-error', role: 'alert' });
    const form = h('form', { class: 'f-form', novalidate: true, onsubmit: (e) => {
      e.preventDefault(); resetErrors(form); status.textContent = ''; let ok = true;
      const e1 = V.req(name.value) || V.max(255)(name.value); if (e1) ok = fail(name, e1);
      const e2 = V.email(email.value); if (e2) ok = fail(email, e2);
      const e3 = V.phone(phone.value); if (e3) ok = fail(phone, e3);
      const e4 = V.futureDate(date.value); if (e4) ok = fail(date, e4);
      if (!ok) { firstInvalid(form); return; }
      if (st.qty < 1) { status.textContent = L('Pilih minimal 1 tiket.', 'Choose at least 1 ticket.'); return; }
      if (!st.unit) { status.textContent = L('Harga tiket belum tersedia. Coba tanggal lain.', 'Ticket price not available. Try another date.'); return; }
      Object.assign(st, { name: name.value.trim(), email: email.value.trim(), phone: phone.value.trim(), date: date.value }); step2();
    } },
      field('pName', t(`${ns}.form.name`), name), field('pEmail', t('page.groupVisit.form.emailAddress'), email), field('pPhone', t('page.groupVisit.form.phoneNumber'), phone),
      field('pDate', t(`${ns}.form.visitDate`), date), priceBox,
      h('div', { class: 'cc-field' }, h('span', { style: 'font-weight:700;font-size:13px', text: `${t(`${ns}.form.selectTicket`)} · ${t(`${ns}.form.ticketGeneral`)}` }),
        h('div', { class: 't-qty' }, h('button', { type: 'button', 'aria-label': '−', onclick: () => setQty(-1), text: '−' }), out, h('button', { type: 'button', 'aria-label': '+', onclick: () => setQty(1), text: '+' }))),
      h('p', { class: 't-note', text: t(`${ns}.form.freeAdmissionNote`) }), h('div', {}, h('button', { class: 'cc-btn', type: 'submit', text: t(`${ns}.form.submit`) })), status);
    clear(root).append(h('div', { class: 'f-card' }, h('h2', { text: t(`${ns}.formTitle`) }), form));
  };
  const step2 = () => {
    const total = st.qty * st.unit; const s = `${ns}.summary`;
    clear(root).append(h('div', { class: 'f-card' }, h('h2', { text: t(`${s}.personalVisit`) }), h('p', { text: t(`${s}.heading`) }),
      h('div', { class: 't-summary' }, [[t(`${s}.yourName`), st.name], [t(`${s}.visitDate`), fmtDate(st.date)], [t(`${s}.numberAndCategory`), `${st.qty} × ${t(`${ns}.form.ticketGeneral`)} (${fmtMoney(st.unit)})`], [t(`${s}.total`), fmtMoney(total)]].map(([a, b]) => h('div', {}, h('span', { text: a }), h('b', { text: b })))),
      h('p', { class: 't-note', text: t(`${s}.disclaimer`) }),
      h('div', { class: 'cc-actions' }, h('button', { class: 'cc-btn ghost', type: 'button', onclick: step1, text: '←' }), h('button', { class: 'cc-btn', type: 'button', onclick: () => step3(total), text: t(`${s}.beginPayment`) }))));
  };
  const step3 = (total) => {
    const p = `${ns}.payment`; const box = h('div', { class: 'cc-loading', text: t(`${p}.selection.loadingMethods`) });
    apiGet('/public/payment-methods').then((ms) => {
      clear(box).className = '';
      if (!ms.length) { box.append(h('p', { text: t(`${p}.selection.emptyMethods`) })); return; }
      box.append(h('div', { class: 't-methods', role: 'radiogroup' }, ms.map((m, i) => h('label', { class: 't-method' }, h('input', { type: 'radio', name: 'pm', value: m.id, checked: i === 0 }), h('b', { text: m.name }), h('small', { text: `${m.paymentType || m.category}${Number(m.feeFlat) ? ` · ${t(`${p}.selection.feeLabel`)} ${fmtMoney(Number(m.feeFlat))}` : ''}` })))));
    }).catch(() => { clear(box).className = ''; box.append(h('p', { class: 'cc-error', text: t('common.error') })); });
    clear(root).append(h('div', { class: 'f-card' }, h('h2', { text: t(`${p}.common.heroTitle`) }),
      h('div', { class: 't-summary' }, [[t(`${p}.common.orderNameLabel`), st.name], [t(`${p}.common.orderDateLabel`), fmtDate(st.date)], [t(`${p}.common.orderTotalLabel`), fmtMoney(total)]].map(([a, b]) => h('div', {}, h('span', { text: a }), h('b', { text: b })))),
      h('h3', { style: 'margin:18px 0 10px', text: t(`${p}.selection.methodTitle`) }), box, h('p', { class: 't-note', style: 'margin-top:16px', text: t(`${p}.common.note`) }),
      h('div', { class: 'f-demo', style: 'margin-top:18px' }, h('strong', { text: L('Pembayaran dilakukan di situs resmi. ', 'Payment is completed on the official site. ') }), L('Situs ini menampilkan harga dan metode pembayaran resmi secara langsung, tetapi transaksi sungguhan hanya dibuat di selasarsunaryo.org.', 'This site shows the official live price and payment methods, but real transactions are created only on selasarsunaryo.org.')),
      h('div', { class: 'cc-actions' }, h('button', { class: 'cc-btn ghost', type: 'button', onclick: step2, text: '←' }), officialLink(t(`${p}.selection.processButton`)))));
  };
  step1();
  return [hero({ crumb: crumbs({ href: '/visit/plan/', text: t('page.plan.title') }, { text: t(`${ns}.formTitle`) }), title: t(`${ns}.formTitle`), lead: t(`${ns}.description`) }), body(root)];
}

/* ============================ CHECK TICKET ============================ */
function checkTicket() {
  const ns = 'page.checkTicket'; const out = h('div', { class: 't-result', 'aria-live': 'polite' });
  const input = text('tid', { maxlength: '100' }); const keyIn = text('tkey', { maxlength: '200', placeholder: L('Opsional', 'Optional') }); const status = h('p', { class: 'cc-error', role: 'alert' });
  const pretty = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  const flat = (o, p = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, pretty(k) + ' › ') : [[p + pretty(k), Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ') : v]])).filter(([, v]) => v !== null && v !== '' && v !== undefined);
  const form = h('form', { class: 'f-form', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); resetErrors(form); status.textContent = ''; clear(out);
    const id = input.value.trim(); if (!/^[A-Za-z0-9_-]{4,100}$/.test(id)) { fail(input, L('Masukkan ID tiket yang valid.', 'Enter a valid ticket ID.')); input.focus(); return; }
    try { const key = keyIn.value.trim() || id; const d = await apiGet(`/public/tickets/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`); flat(d).forEach(([k, v]) => out.append(h('div', {}, h('span', { text: k }), h('b', { text: String(v) })))); if (!out.children.length) out.append(h('p', { text: JSON.stringify(d) })); }
    catch (err) { status.textContent = (err.status === 404 || err.status === 400) ? L('Tiket tidak ditemukan. Periksa ID dan kunci akses pada e-ticket Anda.', 'Ticket not found. Check the ID and access key on your e-ticket.') : L('Terjadi kesalahan. Silakan coba lagi.', 'Something went wrong. Please try again.'); }
  } }, field('tid', t(`${ns}.form.inputLabel`), input), field('tkey', L('Kunci akses (jika tertera di e-ticket)', 'Access key (if shown on your e-ticket)'), keyIn), h('div', {}, h('button', { class: 'cc-btn', type: 'submit', text: t(`${ns}.form.submit`) })), status);
  return [hero({ crumb: crumbs({ href: '/visit/plan/', text: t('page.plan.title') }, { text: t(`${ns}.formTitle`) }), title: t(`${ns}.formTitle`) }), body(h('div', { class: 'f-wrap' }, h('div', { class: 'f-card' }, h('h2', { text: t(`${ns}.formTitle`) }), form, out)))];
}

/* ============================ FACILITIES ============================ */
const facility = (ns, img, key) => () => [hero({ crumb: crumbs({ text: t('navigation.facilities') }, { text: t(`${ns}.title`) }), title: t(`${ns}.title`) }),
  body(h('div', { class: 's-cols' }, reveal(h('div', {}, paras(`${ns}.desc1`, `${ns}.desc2`, `${ns}.desc3`), key === 'library' ? h('p', { style: 'margin-top:24px' }, cta('/visit/library/', t('navigation.visitSub.library'))) : null)), reveal(media(img, t(`${ns}.title`)))))];

/* ============================== ABOUT ============================== */
function history() {
  const p = 'page.history'; const tl = t(`${p}.timeline`);
  return [hero({ crumb: crumbs({ text: t('navigation.about') }, { text: t(`${p}.title`) }), title: t(`${p}.title`) }),
    body(h('div', { class: 's-cols' }, reveal(h('div', {}, paras(`${p}.desc1`, `${p}.desc2`))), reveal(media('/assets/about.jpg', t(`${p}.title`)))),
      h('div', { class: 's-narrow' }, h('div', { class: 's-quote' }, t(`${p}.quoteTop`)), h('p', { text: t(`${p}.quoteBottom`) }),
        h('h2', { style: 'margin-top:50px', text: tl.title }),
        h('div', { class: 's-timeline' }, reveal(h('article', {}, h('h3', { text: tl.y1993 }), h('p', { text: tl.d1993 }))),
          reveal(h('article', {}, h('h3', { text: tl.y1998 }), h('p', {}, h('strong', { text: tl.d1998a_date + ' — ' }), tl.d1998a), h('p', {}, h('strong', { text: tl.d1998b_date + ' — ' }), tl.d1998b))),
          reveal(h('article', {}, h('h3', { text: tl.y1999 }), h('p', { text: tl.d1999 })))),
        h('h2', { style: 'margin-top:50px', text: t(`${p}.mission.title`) }), paras(`${p}.mission.desc1`, `${p}.mission.desc2`)))];
}
function team() {
  const p = 'page.team'; const lang = getLang();
  return [hero({ crumb: crumbs({ text: t('navigation.about') }, { text: t('navigation.aboutSub.team') }), title: t('navigation.aboutSub.team') }),
    body(reveal(h('div', { class: 's-narrow' }, h('span', { class: 'cc-eyebrow', text: t(`${p}.founderTitle`) }), h('h2', { text: t(`${p}.founderName`) }), paras(`${p}.founderBio1`, `${p}.founderBio2`, `${p}.founderBio3`))),
      h('h2', { style: 'margin-top:70px', text: t(`${p}.teamTitle`) }),
      TEAM.map((d) => h('section', {}, h('h3', { class: 's-dept', text: d.label ? d.label[lang] : t(`${p}.dept.${d.dept}`) }), h('div', { class: 's-team' }, d.people.map(([n, r]) => h('div', { class: 's-person' }, h('b', { text: n }), h('span', { text: r })))))))];
}

/* ============================== JOIN ============================== */
function support() {
  const p = 'page.support'; const cols = t(`${p}.patron.columns`);
  return [hero({ crumb: crumbs({ text: t('navigation.join') }, { text: t(`${p}.title`) }), title: t(`${p}.title`) }),
    body(h('div', { class: 's-narrow' }, h('div', { class: 'cc-actions', style: 'margin-bottom:34px' }, h('a', { class: 'cc-btn ghost small', href: '#corporate', text: t(`${p}.nav.corporate`) }), h('a', { class: 'cc-btn ghost small', href: '#patron', text: t(`${p}.nav.patron`) })),
      reveal(h('section', { id: 'corporate', style: 'margin-bottom:70px' }, h('h2', { text: t(`${p}.corporate.title`) }), h('p', { text: t(`${p}.corporate.desc`) }))),
      reveal(h('section', { id: 'patron' }, h('h2', { text: t(`${p}.patron.title`) }), paras(`${p}.patron.desc1`, `${p}.patron.desc2`, `${p}.patron.desc3`),
        h('div', { class: 's-patrons' }, (Array.isArray(cols) ? cols : []).map((c) => h('section', {}, h('h3', { text: c.year }), h('ul', {}, c.members.map((m) => h('li', { text: m }))))))))))];
}
const soon = (ns, crumbKey) => () => [h('section', { class: 's-soon' }, h('span', { class: 'cc-fun', style: 'font:800 14px Manrope;padding:6px 16px;letter-spacing:0', text: t('comingSoon.badge') }), h('h1', { text: t(`${ns}.title`) }), h('p', { text: t(`${ns}.description`) }), cta('/', t('comingSoon.backToHome')))];
function host() {
  const p = 'page.hostEvent';
  return [hero({ crumb: crumbs({ text: t('navigation.join') }, { text: t(`navigation.joinSub.host`) }), title: t(`${p}.title`) }),
    body(h('div', { class: 's-narrow' }, paras(`${p}.desc1`, `${p}.desc2`), h('div', { class: 'cc-actions', style: 'margin-top:26px' }, cta(`${OFFICIAL}/join/host`, t(`${p}.btnDownload`)), cta('/visit/plan/personal/', t(`${p}.btnTickets`), 'ghost'), h('a', { class: 'cc-btn ghost', href: 'mailto:selasarsunaryo@gmail.com', text: 'selasarsunaryo@gmail.com' }))))];
}

/* ============================== router ============================== */
const PAGES = {
  home, exhibitions, pamerans: listPage('pamerans'), programs: listPage('programs'), pameran: () => detail('pamerans'), program: () => detail('programs'),
  visit, location: location_, tips, plan, group: () => visitForm('GROUP'), educational: () => visitForm('EDUCATIONAL'), personal, library: libraryForm, ticketcheck: checkTicket,
  accessibility: soon('page.accessibilityPage'), kopi: facility('page.kopiSelasar', '/assets/kopi.jpg'), shop: facility('page.shopSass', '/assets/shop.jpg'), facilityLibrary: facility('page.librarySass', '/assets/library.jpg', 'library'),
  history, team, support, internship: soon('page.internship'), volunteer: soon('page.volunteer'), host,
};
const TITLES = { home: null, exhibitions: 'page.exhibitionsAndPrograms.title', visit: 'page.visit.title', location: 'page.location.title', tips: 'page.visit.tips', plan: 'page.plan.title', group: 'page.groupVisit.formTitle', educational: 'page.educationalVisit.formTitle', personal: 'page.personalVisit.formTitle', library: 'page.libraryResearch.formTitle', ticketcheck: 'page.checkTicket.formTitle', accessibility: 'page.accessibilityPage.title', kopi: 'page.kopiSelasar.title', shop: 'page.shopSass.title', facilityLibrary: 'page.librarySass.title', history: 'page.history.title', team: 'navigation.aboutSub.team', support: 'page.support.title', internship: 'page.internship.title', volunteer: 'page.volunteer.title', host: 'page.hostEvent.title', pamerans: 'page.exhibitionsAndPrograms.exhibitionsHeading', programs: 'page.exhibitionsAndPrograms.programsHeading' };

await loadI18n();
const name = document.body.dataset.page;
if (name === 'home') document.body.classList.add('cc-home');
const main = $('#main');
try { clear(main).append(...PAGES[name]()); } catch (e) { console.error(e); clear(main).append(h('div', { class: 's-soon' }, h('p', { text: t('common.error') }))); }
if (TITLES[name]) document.title = `${t(TITLES[name])} | Selasar Sunaryo Art Space`;
mountChrome();

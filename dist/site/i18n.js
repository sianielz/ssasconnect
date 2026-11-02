// Indonesian (default) / English copy, taken from the official site's own locale files.
let lang = 'id';
try { lang = localStorage.getItem('ssas_lang') === 'en' ? 'en' : 'id'; } catch { /* storage blocked */ }
let msgs = {};

export const getLang = () => lang;
export async function loadI18n() {
  const res = await fetch(`/i18n/${lang}.json`);
  msgs = await res.json();
  document.documentElement.lang = lang;
}
export function setLang(l) {
  try { localStorage.setItem('ssas_lang', l); } catch { /* ignore */ }
  location.reload();
}
/** t('page.home.hero.title') — returns the key itself when missing. */
export function t(key, vars) {
  let v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), msgs);
  if (v == null) return key;
  if (typeof v !== 'string') return v;
  if (vars) for (const [k, x] of Object.entries(vars)) v = v.replaceAll(`{${k}}`, x);
  return v;
}
export const tObj = (key) => { const v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), msgs); return v && typeof v === 'object' ? v : {}; };
const locale = () => (lang === 'en' ? 'en-GB' : 'id-ID');
export const fmtDate = (iso) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(iso));
export const fmtRange = (a, b) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
export const fmtMoney = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);

// Form builder + validation for visit / library requests.
import { h, $, clear } from './dom.js';
import { t, getLang } from './i18n.js';
import { LIVE_SUBMISSIONS, OFFICIAL } from './config.js';
import { apiPost } from './api.js';

export const L = (id, en) => (getLang() === 'en' ? en : id);
export const PHONE_RE = /^[0-9+\-\s()]+$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const isoToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const MAX_FILE = 5 * 1024 * 1024;
const FILE_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

export function demoBanner() {
  if (LIVE_SUBMISSIONS) return null;
  return h('p', { class: 'f-demo', role: 'note' }, L(
    'Mode demo: formulir ini divalidasi seperti biasa, tetapi belum mengirim apa pun ke sistem SSAS. Untuk pengajuan sungguhan, gunakan ',
    'Demo mode: this form validates as usual but does not send anything to SSAS yet. For a real request, use '), h('a', { href: OFFICIAL, target: '_blank', rel: 'noopener', text: 'selasarsunaryo.org' }), '.');
}

export function field(id, label, control, hint) {
  return h('div', { class: 'cc-field' }, h('label', { for: id, text: label }), control, hint ? h('small', { id: id + '-h', text: hint }) : null, h('span', { class: 'cc-error', id: id + '-e', role: 'alert' }));
}
export function fail(control, msg) { control.setAttribute('aria-invalid', 'true'); const e = $('#' + control.id + '-e'); if (e) e.textContent = msg; return false; }
export function resetErrors(form) { form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid')); form.querySelectorAll('.cc-error').forEach((e) => { e.textContent = ''; }); }
export const firstInvalid = (form) => form.querySelector('[aria-invalid=true]')?.focus();

/** Reusable controls */
export const text = (id, extra = {}) => h('input', { id, type: 'text', maxlength: '255', autocomplete: 'off', placeholder: t('page.groupVisit.form.typePlaceholder'), ...extra });
export const select = (id, options, placeholder) => h('select', { id }, h('option', { value: '', text: placeholder || t('page.groupVisit.form.chooseOne') }), options.map((o) => (typeof o === 'string' ? h('option', { value: o, text: o }) : h('option', { value: o.value, text: o.label }))));

/** Validators — return an error string or ''. */
export const V = {
  req: (v) => (String(v ?? '').trim() ? '' : L('Wajib diisi.', 'Required.')),
  max: (n) => (v) => (String(v).length > n ? L(`Maksimal ${n} karakter.`, `At most ${n} characters.`) : ''),
  phone: (v) => (!String(v).trim() ? L('Wajib diisi.', 'Required.') : String(v).trim().length < 6 ? L('Minimal 6 digit.', 'At least 6 digits.') : String(v).length > 30 ? L('Maksimal 30 karakter.', 'At most 30 characters.') : !PHONE_RE.test(v) ? L('Hanya angka dan simbol + - ( ).', 'Digits and + - ( ) only.') : ''),
  email: (v) => (!String(v).trim() ? L('Wajib diisi.', 'Required.') : !EMAIL_RE.test(String(v).trim()) ? L('Alamat email tidak valid.', 'Invalid email address.') : ''),
  futureDate: (v) => (!v ? L('Tanggal kunjungan wajib diisi.', 'Visit date is required.') : Number.isNaN(Date.parse(v)) ? L('Tanggal tidak valid.', 'Invalid date.') : new Date(v) < today() ? L('Tanggal kunjungan tidak boleh di masa lalu.', 'The visit date cannot be in the past.') : ''),
  file: (f) => (!f ? '' : !FILE_TYPES.includes(f.type) ? L('Hanya PDF, DOC, atau DOCX.', 'PDF, DOC or DOCX only.') : f.size > MAX_FILE ? L('Ukuran maksimal 5 MB.', 'Maximum size is 5 MB.') : ''),
};

/**
 * spec: { fields: [{ id, label, control, validate(value, control), hint }], agreeLabel, submitLabel, send(values) -> Promise, onDone() }
 */
export function buildForm({ fields, groups, agreeLabel, send, successTitle, successMessage, errorKey }) {
  const agree = h('input', { id: 'f-agree', type: 'checkbox' });
  const status = h('p', { role: 'status', class: 'cc-error' });
  const btn = h('button', { class: 'cc-btn', type: 'submit', text: t('page.groupVisit.form.submit') });
  const all = fields.flat();
  const body = (groups || [{ fields }]).map((g) => h('fieldset', {}, g.legend ? h('legend', { text: g.legend }) : null, g.fields.map((f) => field(f.id, f.label, f.control, f.hint))));
  const form = h('form', { class: 'f-form', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); resetErrors(form); status.textContent = '';
    let ok = true; const values = {};
    for (const f of all) {
      const c = f.control; const v = c.type === 'file' ? c.files[0] : c.value; values[f.id] = v;
      const err = f.validate ? f.validate(v, c) : '';
      if (err) ok = fail(c, err);
    }
    if (!agree.checked) { agree.setAttribute('aria-invalid', 'true'); $('#f-agree-e').textContent = L('Centang untuk melanjutkan.', 'Please tick to continue.'); ok = false; }
    if (!ok) { status.textContent = `${t(`${errorKey}.errorTitle`)} — ${t(`${errorKey}.errorCheckFields`)}`; firstInvalid(form); return; }
    btn.disabled = true; btn.textContent = t(`${errorKey}.submitting`);
    try {
      const r = await send(values);
      const box = h('div', { class: 'f-ok', role: 'status' }, h('h3', { text: successTitle }), h('p', { text: successMessage }), r?.demo ? h('p', { class: 't-note', text: L('(Demo: tidak ada data yang dikirim.)', '(Demo: nothing was sent.)') }) : null);
      form.replaceWith(box); box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      status.textContent = err.status === 429 ? (err.message || t(`${errorKey}.errorTooMany`)) : (err.message && err.status ? err.message : t(`${errorKey}.errorGeneral`));
      btn.disabled = false; btn.textContent = t('page.groupVisit.form.submit');
    }
  } },
    body,
    h('div', { class: 'cc-field' }, h('label', { class: 'cc-check', for: 'f-agree' }, agree, h('span', { text: agreeLabel })), h('span', { class: 'cc-error', id: 'f-agree-e', role: 'alert' })),
    h('div', {}, btn), status);
  return form;
}

/** POST (live) or simulate (demo). */
export async function submitRequest(path, payload) {
  if (LIVE_SUBMISSIONS) return apiPost(path, payload);
  await new Promise((r) => setTimeout(r, 700));
  return { demo: true };
}
export { clear };

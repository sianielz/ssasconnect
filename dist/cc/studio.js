import { client, configured, h, $, clear, mountChrome, setupNotice, artworkUrls, avatarUrl, prepareImage, safeUrl,
  toast, errMsg, fmtDateTime, MEDIA, STATUS_LABEL, FORMATS, nearestFormat } from './cc.js';

mountChrome();
const body = $('#body');
const next = (() => { const n = new URLSearchParams(location.search).get('next') || ''; return /^[\w./?=&%#-]+$/.test(n) && !n.startsWith('/') && !n.includes('..') ? n : ''; })();
let sb, user, profile, editing = null;

async function main() {
  if (!configured) { clear(body).className = ''; body.append(setupNotice()); return; }
  sb = await client();
  sb.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_OUT') render(); });
  render();
}

async function render() {
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  clear(body).className = '';
  if (!user) return renderAuth();
  if (next) { location.replace(next); return; }
  profile = (await sb.from('cc_artist_profiles').select('*').eq('id', user.id).maybeSingle()).data;
  if (!profile) return renderProfileForm(true);
  renderDashboard();
}

/* ------------------------------------------------------------ auth ---- */
function field(id, label, input, hint) {
  return h('div', { class: 'cc-field' }, h('label', { for: id, text: label }), input, hint ? h('small', { id: id + '-h', text: hint }) : null, h('span', { class: 'cc-error', id: id + '-e', role: 'alert' }));
}
function fail(input, msg) { input.setAttribute('aria-invalid', 'true'); const e = $('#' + input.id + '-e'); if (e) e.textContent = msg; return false; }
function resetErrors(form) { form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid')); form.querySelectorAll('.cc-error').forEach((e) => { e.textContent = ''; }); }
function firstInvalid(form) { form.querySelector('[aria-invalid=true]')?.focus(); }

function renderAuth() {
  let signup = false;
  const wrap = h('div', { class: 'cc-card', style: 'max-width:480px;margin:20px auto' });
  const draw = () => {
    clear(wrap);
    const email = h('input', { id: 'em', type: 'email', autocomplete: 'email', required: true });
    const pw = h('input', { id: 'pw', type: 'password', autocomplete: signup ? 'new-password' : 'current-password', required: true, minlength: '8' });
    const msg = h('p', { role: 'status', class: 'cc-muted' });
    const btn = h('button', { class: 'cc-btn', type: 'submit', text: signup ? 'Create account' : 'Sign in' });
    const form = h('form', { class: 'cc-form', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); resetErrors(form); msg.textContent = '';
      let ok = true;
      if (!/^\S+@\S+\.\S+$/.test(email.value)) ok = fail(email, 'Enter a valid email address.');
      if (pw.value.length < 8) ok = fail(pw, 'Use at least 8 characters.');
      if (!ok) return firstInvalid(form);
      btn.disabled = true;
      const res = signup
        ? await sb.auth.signUp({ email: email.value.trim(), password: pw.value, options: { emailRedirectTo: location.origin + location.pathname } })
        : await sb.auth.signInWithPassword({ email: email.value.trim(), password: pw.value });
      btn.disabled = false;
      if (res.error) { msg.className = 'cc-error'; msg.textContent = res.error.message; return; }
      if (signup && !res.data.session) { msg.className = 'cc-count'; msg.textContent = 'Check your inbox and confirm your email, then sign in. Verified email is also required to vote.'; return; }
      render();
    } },
      field('em', 'Email', email), field('pw', 'Password', pw, signup ? 'At least 8 characters.' : null), btn, msg);
    wrap.append(h('h1', { style: 'font-size:2rem;margin-bottom:6px', text: signup ? 'Create your artist account' : 'Welcome back' }),
      h('p', { class: 'cc-muted', text: 'Your email is never shown publicly.' }), form,
      h('p', {}, h('button', { class: 'cc-btn ghost small', type: 'button', onclick: () => { signup = !signup; draw(); }, text: signup ? 'I already have an account' : 'New here? Create an account' })));
  };
  draw(); body.append(wrap);
}

/* --------------------------------------------------------- profile ---- */
function renderProfileForm(creating) {
  clear(body);
  const p = profile || {};
  const f = {
    username: h('input', { id: 'pu', type: 'text', value: p.username || '', disabled: !creating, required: true, autocomplete: 'off', maxlength: '24' }),
    name: h('input', { id: 'pn', type: 'text', value: p.display_name || '', required: true, maxlength: '60', autocomplete: 'name' }),
    bio: h('textarea', { id: 'pb', maxlength: '500', text: p.bio || '' }),
    interests: h('input', { id: 'pi', type: 'text', value: (p.interests || []).join(', '), placeholder: 'painting, printmaking' }),
    city: h('input', { id: 'pc', type: 'text', value: p.city || '', maxlength: '60' }),
    links: h('textarea', { id: 'pl', style: 'min-height:80px', placeholder: 'https://instagram.com/you', text: (p.links || []).join('\n') }),
    avatar: h('input', { id: 'pa', type: 'file', accept: 'image/jpeg,image/png,image/webp' }),
  };
  const btn = h('button', { class: 'cc-btn', type: 'submit', text: creating ? 'Create profile' : 'Save profile' });
  const form = h('form', { class: 'cc-form', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); resetErrors(form);
    let ok = true;
    const username = f.username.value.trim().toLowerCase();
    if (creating && !/^[a-z0-9_]{3,24}$/.test(username)) ok = fail(f.username, '3–24 characters: lowercase letters, numbers, underscore.');
    if (f.name.value.trim().length < 2) ok = fail(f.name, 'Enter your display name (2–60 characters).');
    const links = f.links.value.split('\n').map((s) => s.trim()).filter(Boolean);
    if (links.length > 4 || links.some((l) => !safeUrl(l))) ok = fail(f.links, 'Up to 4 links, each starting with https://');
    const interests = f.interests.value.split(',').map((s) => s.trim()).filter(Boolean);
    if (interests.length > 8) ok = fail(f.interests, 'At most 8 interests.');
    if (!ok) return firstInvalid(form);
    btn.disabled = true;
    try {
      let avatar_path = p.avatar_path || null;
      if (f.avatar.files[0]) {
        const img = await prepareImage(f.avatar.files[0], { maxSide: 512 });
        const path = `${user.id}/avatar-${Date.now()}.${img.ext}`;
        const up = await sb.storage.from('cc-avatars').upload(path, img.blob, { contentType: img.blob.type });
        if (up.error) throw up.error;
        if (avatar_path) await sb.storage.from('cc-avatars').remove([avatar_path]);
        avatar_path = path;
      }
      const row = { display_name: f.name.value.trim(), bio: f.bio.value.trim() || null, interests, city: f.city.value.trim() || null, links, avatar_path };
      const res = creating ? await sb.from('cc_artist_profiles').insert({ id: user.id, username, ...row }) : await sb.from('cc_artist_profiles').update(row).eq('id', user.id);
      if (res.error) { if (res.error.code === '23505') { fail(f.username, 'That username is taken.'); firstInvalid(form); return; } throw res.error; }
      toast('Profile saved.', 'ok'); render();
    } catch (err) { toast(errMsg(err), 'error'); } finally { btn.disabled = false; }
  } },
    field('pu', 'Username', f.username, creating ? 'Public, used in your profile link. Cannot be changed later.' : 'Usernames cannot be changed.'),
    field('pn', 'Display name', f.name), field('pb', 'Short biography', f.bio, 'Up to 500 characters. Shown publicly.'),
    field('pi', 'Artistic interests', f.interests, 'Separate with commas.'), field('pc', 'City (optional)', f.city),
    field('pl', 'Portfolio or social links (optional)', f.links, 'One per line, https:// only.'),
    field('pa', 'Profile photo (optional)', f.avatar, 'JPEG, PNG or WebP. Location data is removed.'),
    h('div', { class: 'cc-actions' }, btn, creating ? null : h('button', { class: 'cc-btn ghost', type: 'button', onclick: renderDashboard, text: 'Cancel' })));
  body.append(h('h1', { style: 'font-size:2.2rem;margin-bottom:6px', text: creating ? 'Set up your artist profile' : 'Edit profile' }),
    h('p', { class: 'cc-muted', text: 'Only these fields are public. Your email and password are never shown.' }), form);
}

/* --------------------------------------------------------- dashboard -- */
async function renderDashboard() {
  clear(body);
  const avatar = await avatarUrl(profile.avatar_path);
  body.append(h('div', { class: 'cc-profile', style: 'flex-wrap:wrap;margin-bottom:28px' },
    avatar ? h('img', { class: 'cc-avatar', src: avatar, alt: '' }) : h('span', { class: 'cc-avatar', 'aria-hidden': 'true' }),
    h('div', { style: 'flex:1' }, h('span', { class: 'cc-eyebrow', text: 'My studio' }), h('h1', { style: 'font-size:2rem', text: profile.display_name }),
      h('a', { href: `artist.html?u=${encodeURIComponent(profile.username)}`, text: `View public profile (@${profile.username})` })),
    h('div', { class: 'cc-actions' },
      h('button', { class: 'cc-btn ghost small', type: 'button', onclick: () => renderProfileForm(false), text: 'Edit profile' }),
      h('button', { class: 'cc-btn ghost small', type: 'button', onclick: async () => { await sb.auth.signOut(); render(); }, text: 'Sign out' }))));
  body.append(h('div', { id: 'form-slot' }), h('h2', { style: 'font-size:1.6rem;margin:36px 0 14px', text: 'My submissions' }), h('div', { id: 'subs', class: 'cc-loading', text: 'Loading…' }));
  drawArtworkForm();
  loadSubmissions();
}

async function loadSubmissions() {
  const box = $('#subs');
  const { data: arts, error } = await sb.from('cc_artworks').select('*').eq('artist_id', user.id).order('created_at', { ascending: false });
  if (error) { clear(box).className = ''; box.append(h('p', { class: 'cc-error', text: 'Could not load your submissions.' })); return; }
  const ids = arts.map((a) => a.id);
  const logs = ids.length ? (await sb.from('cc_artwork_moderation_logs').select('*').in('artwork_id', ids).order('created_at')).data || [] : [];
  const url = await artworkUrls(arts.map((a) => a.image_path));
  clear(box).className = '';
  if (!arts.length) { box.append(h('div', { class: 'cc-empty', text: 'You have not added any artwork yet. Use the form above to get started.' })); return; }
  const list = h('ul', { class: 'cc-list' });
  for (const a of arts) {
    const editable = ['draft', 'changes_requested', 'rejected'].includes(a.status);
    const my = logs.filter((l) => l.artwork_id === a.id);
    list.append(h('li', { class: 'cc-row' },
      h('img', { src: url(a.image_path), alt: '' }),
      h('div', {},
        h('h3', { text: a.title }),
        h('p', { class: 'cc-muted', style: 'margin:2px 0 6px', text: `${a.medium} · ${a.year_created}` }),
        h('span', { class: `cc-pill ${a.status}`, text: STATUS_LABEL[a.status] }),
        a.review_note ? h('p', { class: 'cc-note' }, h('strong', { text: 'Message from the SSAS team: ' }), a.review_note) : null,
        a.status === 'pending' ? h('p', { class: 'cc-muted', style: 'margin:6px 0 0;font-size:.9rem', text: 'In review. It stays private until approved.' }) : null,
        my.length ? h('details', { style: 'margin-top:8px' }, h('summary', { text: 'History' }),
          h('ul', { style: 'margin:6px 0 0;padding-left:18px;font-size:.88rem' }, my.map((l) => h('li', { text: `${fmtDateTime(l.created_at)} — ${l.action.replace('_', ' ')}${l.note ? `: ${l.note}` : ''}` })))) : null),
      h('div', { class: 'cc-actions' },
        a.status === 'approved' ? h('a', { class: 'cc-btn small ghost', href: `artwork.html?id=${a.id}`, text: 'View' }) : null,
        editable ? h('button', { class: 'cc-btn small ghost', type: 'button', onclick: () => { editing = a; drawArtworkForm(); $('#form-slot').scrollIntoView({ behavior: 'smooth' }); }, text: 'Edit' }) : null,
        editable ? h('button', { class: 'cc-btn small', type: 'button', onclick: () => submitFor(a, list), text: a.status === 'draft' ? 'Submit for review' : 'Resubmit' }) : null,
        editable ? h('button', { class: 'cc-btn small danger', type: 'button', onclick: () => removeArtwork(a), text: 'Delete' }) : null)));
  }
  box.append(list);
}

async function submitFor(a) {
  if (!(a.declared_original && a.accepted_guidelines && a.consent_display)) { toast('Edit this artwork and accept all three declarations first.', 'error'); return; }
  const { error } = await sb.rpc('cc_submit_artwork', { p_id: a.id });
  if (error) return toast(errMsg(error), 'error');
  toast('Submitted for review. It stays private until approved.', 'ok'); loadSubmissions();
}
async function removeArtwork(a) {
  if (!confirm(`Delete “${a.title}”? This cannot be undone.`)) return;
  const { error } = await sb.from('cc_artworks').delete().eq('id', a.id);
  if (error) return toast(errMsg(error), 'error');
  await sb.storage.from('cc-artworks').remove([a.image_path]);
  if (editing?.id === a.id) { editing = null; drawArtworkForm(); }
  toast('Artwork deleted.', 'ok'); loadSubmissions();
}

/* ---------------------------------------------------- submission form -- */
function drawArtworkForm() {
  const slot = clear($('#form-slot'));
  const a = editing || {};
  const thisYear = new Date().getFullYear();
  const f = {
    title: h('input', { id: 'at', type: 'text', value: a.title || '', maxlength: '120', required: true }),
    desc: h('textarea', { id: 'ad', maxlength: '2000', required: true, text: a.description || '' }),
    medium: h('select', { id: 'am', required: true }, h('option', { value: '', text: 'Choose…' }), MEDIA.map((m) => h('option', { value: m, selected: a.medium === m, text: m[0].toUpperCase() + m.slice(1) }))),
    year: h('input', { id: 'ay', type: 'number', min: '1900', max: String(thisYear), value: a.year_created || thisYear, required: true, inputmode: 'numeric' }),
    dims: h('input', { id: 'ax', type: 'text', value: a.dimensions || '', maxlength: '60', placeholder: 'e.g. 60 × 80 cm' }),
    cat: h('input', { id: 'ac', type: 'text', value: a.category || '', maxlength: '40', placeholder: 'e.g. landscape, portrait, abstract' }),
    file: h('input', { id: 'af', type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'sr-only', style: 'position:absolute;opacity:0;width:1px;height:1px' }),
    orig: h('input', { id: 'c1', type: 'checkbox', checked: !!a.declared_original }),
    guide: h('input', { id: 'c2', type: 'checkbox', checked: !!a.accepted_guidelines }),
    consent: h('input', { id: 'c3', type: 'checkbox', checked: !!a.consent_display }),
  };
  let picked = null;
  let formatChoice = a.format || 'landscape', formatManual = !!editing;
  const fmtRadios = Object.entries(FORMATS).map(([k, v]) => {
    const r = h('input', { type: 'radio', name: 'fmt', id: 'fmt-' + k, value: k, checked: k === formatChoice });
    r.addEventListener('change', () => { formatChoice = k; formatManual = true; });
    return h('label', { class: 'cc-fmt', for: 'fmt-' + k }, r,
      h('span', { class: 'cc-fmt-shape', 'aria-hidden': 'true', style: `aspect-ratio:${v.ratio}` }), h('span', { text: `${v.label} · ${v.note}` }));
  });
  const preview = h('div', { class: 'cc-drop', tabindex: '-1' });
  const drawPreview = async () => {
    clear(preview);
    if (picked) preview.append(h('img', { src: URL.createObjectURL(picked.blob), alt: 'Preview of your artwork' }), h('span', { class: 'cc-muted', text: `${picked.width}×${picked.height}px · ${(picked.blob.size / 1048576).toFixed(2)} MB (optimised). Tap to change.` }));
    else if (editing) { const u = await artworkUrls([a.image_path]); preview.append(h('img', { src: u(a.image_path), alt: 'Current artwork image' }), h('span', { class: 'cc-muted', text: 'Tap to replace the image.' })); }
    else preview.append(h('strong', { text: 'Choose or drop an image' }), h('span', { class: 'cc-muted', text: 'JPEG, PNG or WebP, up to 15 MB. It is resized and location data is removed.' }));
  };
  const pick = async (file) => {
    $('#af-e').textContent = '';
    try {
      picked = await prepareImage(file); f.file.removeAttribute('aria-invalid'); drawPreview();
      if (!formatManual) { formatChoice = nearestFormat(picked.width / picked.height); $('#fmt-' + formatChoice).checked = true; }
    }
    catch (err) { picked = null; f.file.setAttribute('aria-invalid', 'true'); $('#af-e').textContent = errMsg(err); drawPreview(); }
  };
  f.file.addEventListener('change', () => f.file.files[0] && pick(f.file.files[0]));
  const label = h('label', { for: 'af', style: 'display:block' }, preview);
  ['dragover', 'dragenter'].forEach((ev) => label.addEventListener(ev, (e) => { e.preventDefault(); preview.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => label.addEventListener(ev, () => preview.classList.remove('over')));
  label.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); });
  drawPreview();

  const status = h('p', { role: 'status', class: 'cc-muted' });
  const save = async (andSubmit) => {
    resetErrors(form); status.textContent = '';
    let ok = true;
    if (f.title.value.trim().length < 2) ok = fail(f.title, 'Give your artwork a title.');
    if (f.desc.value.trim().length < 10) ok = fail(f.desc, 'Write at least 10 characters about the work.');
    if (!f.medium.value) ok = fail(f.medium, 'Choose a medium.');
    const yr = +f.year.value; if (!(yr >= 1900 && yr <= thisYear)) ok = fail(f.year, `Enter a year between 1900 and ${thisYear}.`);
    if (!editing && !picked) { f.file.setAttribute('aria-invalid', 'true'); $('#af-e').textContent = 'Add an image of your artwork.'; ok = false; }
    if (andSubmit) for (const [c, id] of [[f.orig, 'c1'], [f.guide, 'c2'], [f.consent, 'c3']]) if (!c.checked) { c.setAttribute('aria-invalid', 'true'); $('#c-e').textContent = 'Please accept all three declarations to submit.'; ok = false; }
    if (!ok) { (form.querySelector('[aria-invalid=true]') || form).focus(); return; }
    buttons.forEach((b) => { b.disabled = true; });
    status.textContent = 'Saving…';
    let uploaded = null;
    try {
      let image_path = a.image_path;
      if (picked) {
        uploaded = `${user.id}/${crypto.randomUUID()}.${picked.ext}`;
        const up = await sb.storage.from('cc-artworks').upload(uploaded, picked.blob, { contentType: picked.blob.type });
        if (up.error) throw up.error;
        image_path = uploaded;
      }
      const row = { title: f.title.value.trim(), description: f.desc.value.trim(), medium: f.medium.value, year_created: yr,
        dimensions: f.dims.value.trim() || null, category: f.cat.value.trim() || null, image_path, format: formatChoice,
        declared_original: f.orig.checked, accepted_guidelines: f.guide.checked, consent_display: f.consent.checked };
      let id = a.id;
      if (editing) { const r = await sb.from('cc_artworks').update(row).eq('id', a.id); if (r.error) throw r.error; }
      else { const r = await sb.from('cc_artworks').insert({ artist_id: user.id, ...row }).select('id').single(); if (r.error) throw r.error; id = r.data.id; }
      if (picked && editing && a.image_path !== uploaded) await sb.storage.from('cc-artworks').remove([a.image_path]);
      if (andSubmit) { const r = await sb.rpc('cc_submit_artwork', { p_id: id }); if (r.error) throw r.error; }
      toast(andSubmit ? 'Submitted for review. It stays private until approved.' : 'Draft saved.', 'ok');
      editing = null; drawArtworkForm(); loadSubmissions();
    } catch (err) {
      if (uploaded && !editing) await sb.storage.from('cc-artworks').remove([uploaded]);
      status.className = 'cc-error'; status.textContent = errMsg(err); toast(errMsg(err), 'error');
      buttons.forEach((b) => { b.disabled = false; });
    }
  };
  const bSave = h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => save(false), text: 'Save draft' });
  const bSubmit = h('button', { class: 'cc-btn', type: 'submit', text: editing && editing.status !== 'draft' ? 'Save & resubmit' : 'Submit for review' });
  const buttons = [bSave, bSubmit];
  const form = h('form', { class: 'cc-form', novalidate: true, tabindex: '-1', onsubmit: (e) => { e.preventDefault(); save(true); } },
    editing?.review_note ? h('p', { class: 'cc-note' }, h('strong', { text: 'Reviewer feedback: ' }), editing.review_note) : null,
    h('div', { class: 'cc-field' }, h('span', { style: 'font-weight:700;font-size:.9rem', text: 'Artwork image' }), f.file, label, h('span', { class: 'cc-error', id: 'af-e', role: 'alert' })),
    h('fieldset', { class: 'cc-field', style: 'border:0;padding:0;margin:0' }, h('legend', { text: 'Canvas format' }),
      h('div', { class: 'cc-fmts' }, fmtRadios), h('small', { text: 'How your artwork is presented on the easel. We suggest one from your photo; you can change it. Your image is never cropped.' })),
    field('at', 'Title', f.title), field('ad', 'Description / artist statement', f.desc, 'Tell visitors about the idea, process or story. Up to 2000 characters.'),
    h('div', { class: 'cc-two' }, field('am', 'Medium', f.medium), field('ay', 'Year created', f.year)),
    h('div', { class: 'cc-two' }, field('ax', 'Dimensions (optional)', f.dims), field('ac', 'Category (optional)', f.cat)),
    h('fieldset', { class: 'cc-field', style: 'border:0;padding:0;margin:0' }, h('legend', { text: 'Declarations' }),
      h('label', { class: 'cc-check', for: 'c1' }, f.orig, h('span', { text: 'This is my original work, and I hold the rights to share it.' })),
      h('label', { class: 'cc-check', for: 'c2' }, f.guide, h('span', {}, 'I agree to the ', h('a', { href: 'creative-canvas.html#guidelines', target: '_blank', text: 'community guidelines' }), '.')),
      h('label', { class: 'cc-check', for: 'c3' }, f.consent, h('span', { text: 'I allow SSAS to display this artwork on its website, with credit to me. I keep ownership and can request removal at any time.' })),
      h('span', { class: 'cc-error', id: 'c-e', role: 'alert' })),
    h('div', { class: 'cc-actions' }, bSave, bSubmit, editing ? h('button', { class: 'cc-btn ghost', type: 'button', onclick: () => { editing = null; drawArtworkForm(); }, text: 'Cancel edit' }) : null), status);
  slot.append(h('div', { class: 'cc-card' }, h('h2', { style: 'font-size:1.6rem;margin-bottom:16px', text: editing ? `Edit “${a.title}”` : 'Submit new artwork' }), form));
}

main();

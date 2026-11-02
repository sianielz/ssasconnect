// 3D Virtual Easel. Upgrades the CSS easel from cc.js in place using the Three.js
// build already bundled with this site (assets/three.module.js). If WebGL or the
// image texture is unavailable, the CSS easel simply stays.
import { h, formatRatio } from './cc.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

export async function upgradeEasel(figure, imageUrl, title, format) {
  const stage = figure.querySelector('.easel-stage');
  if (!stage || !imageUrl || !webgl()) return;
  let THREE;
  try { THREE = await import('../assets/three.module.js'); } catch { return; }

  const box = h('div', { class: 'easel3d', role: 'group', tabindex: '0',
    'aria-label': `3D easel showing “${title}”. Drag or use the left and right arrow keys to rotate.` });
  const tex = await new Promise((res) => {
    const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
    loader.load(imageUrl, res, undefined, () => res(null));
  });
  if (!tex) return;                       // keep the CSS easel
  tex.colorSpace = THREE.SRGBColorSpace;
  const aspect = tex.image.width / tex.image.height;   // the photo
  const ratio = formatRatio(format);                    // the canvas the artist chose

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  box.append(renderer.domElement);

  const scene = new THREE.Scene(); scene.background = new THREE.Color('#f1e4ff');
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const wood = new THREE.MeshStandardMaterial({ color: '#a2744a', roughness: 0.65 });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#5f3f22', roughness: 0.5, metalness: 0.05 });
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const up = new THREE.Vector3(0, 1, 0);
  const beam = (a, b, t, mat = wood) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const m = cast(new THREE.Mesh(new THREE.BoxGeometry(t, d.length(), t * 0.8), mat));
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(up, d.normalize()); return m;
  };

  // room
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: '#ffd98a', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), new THREE.MeshStandardMaterial({ color: '#f1e4ff', emissive: '#f4d9ff', emissiveIntensity: 0.55, roughness: 1 }));
  wall.position.set(0, 7, -3.4); wall.receiveShadow = true; scene.add(wall);

  // easel
  const model = new THREE.Group(); scene.add(model);
  const H = 2.55, lean = 0.55;
  const lx = (y) => 0.62 - 0.12 * (y / H), lz = (y) => 0.5 - lean * (y / H);
  for (const s of [-1, 1]) model.add(beam(new THREE.Vector3(s * lx(0), 0, lz(0)), new THREE.Vector3(s * lx(H), H, lz(H)), 0.09));
  model.add(beam(new THREE.Vector3(0, 0, -1.05), new THREE.Vector3(0, H - 0.1, -0.12), 0.08));
  const crossY = 1.15;
  const cross = cast(new THREE.Mesh(new THREE.BoxGeometry(2 * lx(crossY), 0.07, 0.05), wood));
  cross.position.set(0, crossY, lz(crossY) - 0.06); model.add(cross);
  const bar = beam(new THREE.Vector3(-lx(H - 0.2) - 0.06, H - 0.2, lz(H - 0.2) + 0.07), new THREE.Vector3(lx(H - 0.2) + 0.06, H - 0.2, lz(H - 0.2) + 0.07), 0.09, woodDark); model.add(bar);
  const trayY = 0.62;
  const tray = cast(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 0.3), woodDark));
  tray.position.set(0, trayY, lz(trayY) + 0.15); model.add(tray);

  // artwork: image shown whole on a mat inside a frame (no crop, no stretch)
  const maxW = 1.8, maxH = 1.55;
  const W = ratio >= maxW / maxH ? maxW : maxH * ratio, Ht = W / ratio;
  const mat = 0.1, fr = 0.07, depth = 0.1;
  const art = new THREE.Group();
  const tilt = Math.atan(lean / H);
  art.position.set(0, trayY + 0.035, lz(trayY) + 0.11); art.rotation.x = -tilt;
  const oW = W + 2 * (mat + fr), oH = Ht + 2 * (mat + fr);
  const cy = oH / 2;
  const bars = [[oW, fr, 0, oH - fr / 2], [oW, fr, 0, fr / 2], [fr, oH, -oW / 2 + fr / 2, cy], [fr, oH, oW / 2 - fr / 2, cy]];
  for (const [w, hh, x, y] of bars) { const m = cast(new THREE.Mesh(new THREE.BoxGeometry(w, hh, depth), woodDark)); m.position.set(x, y, 0); art.add(m); }
  const matte = new THREE.Mesh(new THREE.BoxGeometry(oW - 2 * fr, oH - 2 * fr, 0.02), new THREE.MeshStandardMaterial({ color: '#faf7f0', roughness: 1 }));
  matte.position.set(0, cy, -0.02); matte.receiveShadow = true; art.add(matte);
  // the photo is shown whole inside the chosen canvas (contain): never cropped or stretched
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(W, Ht), new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 1 }));
  panel.position.set(0, cy, -0.012); art.add(panel);
  const iw = Math.min(W, Ht * aspect), ih = iw / aspect;
  const img = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  img.position.set(0, cy, -0.006); art.add(img);
  model.add(art);

  // lights
  scene.add(new THREE.HemisphereLight("#fff3ff", "#ffcf8b", 1.7));
  const spot = new THREE.SpotLight("#fff1d6", 100, 14, 0.55, 0.85, 1.4);
  spot.position.set(1.8, 5.2, 4.2); spot.target.position.set(0, 1.5, 0); spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0006; spot.shadow.radius = 5;
  scene.add(spot, spot.target);

  // view + interaction
  let yaw = 0, target = 0, pitch = 0, dragging = false, lastX = 0, touched = false, visible = true, raf = 0;
  const motion = !reduced();
  const lim = 1.15;
  const place = () => {
    const wide = box.clientWidth / box.clientHeight;
    const dist = Math.max(5.6, (Math.max(oW, 2.0) + 0.9) / (0.5735 * wide));
    camera.position.set(0, 1.7 + pitch * 1.4, dist); camera.lookAt(0, 1.25, 0);
  };
  const resize = () => {
    const w = box.clientWidth, hh = box.clientHeight; if (!w || !hh) return;
    renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); place(); draw();
  };
  const draw = () => { model.rotation.y = yaw; renderer.render(scene, camera); };
  const loop = (t) => {
    raf = 0;
    if (!visible) return;
    if (motion && !touched) target = Math.sin(t / 2600) * 0.32;
    yaw += (target - yaw) * 0.08;
    draw();
    if (motion && !touched || Math.abs(target - yaw) > 0.002) raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  box.addEventListener('pointerdown', (e) => { dragging = true; touched = true; lastX = e.clientX; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', (e) => { if (!dragging) return; target = Math.max(-lim, Math.min(lim, target + (e.clientX - lastX) * 0.009)); lastX = e.clientX; kick(); });
  const end = () => { dragging = false; }; box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key]; if (k == null) return;
    e.preventDefault(); touched = true; target = Math.max(-lim, Math.min(lim, target + k)); kick();
  });
  const controls = h('div', { class: 'easel3d-ctl' },
    h('button', { type: 'button', class: 'cc-btn small ghost', 'aria-label': 'Rotate left', onclick: () => { touched = true; target = Math.max(-lim, target - 0.3); kick(); }, text: '◀' }),
    h('button', { type: 'button', class: 'cc-btn small ghost', onclick: () => { touched = true; target = 0; kick(); }, text: 'Front' }),
    h('button', { type: 'button', class: 'cc-btn small ghost', 'aria-label': 'Rotate right', onclick: () => { touched = true; target = Math.min(lim, target + 0.3); kick(); }, text: '▶' }),
    h('button', { type: 'button', class: 'cc-btn small ghost', 'aria-pressed': 'false', id: 'flat-toggle', text: 'Flat view' }));

  const flat = stage; const wrap = h('div', { class: 'easel3d-wrap' }, box);
  flat.before(wrap); flat.hidden = true; flat.after(controls);
  const toggle = controls.querySelector('#flat-toggle');
  toggle.addEventListener('click', () => {
    const on = toggle.getAttribute('aria-pressed') === 'true';
    toggle.setAttribute('aria-pressed', String(!on)); toggle.textContent = on ? 'Flat view' : '3D view';
    flat.hidden = on; wrap.hidden = !on;
  });
  new ResizeObserver(resize).observe(box);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); }).observe(box);
  resize(); kick();
  return () => { cancelAnimationFrame(raf); renderer.dispose(); };
}

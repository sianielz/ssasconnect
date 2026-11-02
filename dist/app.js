const $ = s => document.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = reduced.matches;
document.documentElement.classList.toggle('js-motion', !paused);
const observer = new IntersectionObserver(entries => entries.forEach(e => { if(e.isIntersecting){e.target.classList.add('visible');observer.unobserve(e.target);} }),{threshold:.08});
document.querySelectorAll('.reveal').forEach(el=>observer.observe(el));
$('.menu-toggle').onclick=()=>{const open=$('.nav nav').classList.toggle('open');$('.menu-toggle').setAttribute('aria-expanded',open);$('.menu-toggle').setAttribute('aria-label',open?'Tutup menu':'Buka menu');};
document.querySelectorAll('.nav nav a').forEach(a=>a.onclick=()=>{$('.nav nav').classList.remove('open');$('.menu-toggle').setAttribute('aria-expanded','false');});
function updateTime(){ $('#local-time').textContent=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'}).format(new Date()); } updateTime();setInterval(updateTime,60000);
addEventListener('scroll',()=>{const max=document.documentElement.scrollHeight-innerHeight;$('.scroll-progress').style.width=`${max>0?scrollY/max*100:0}%`;},{passive:true});
function updateMotion(){document.documentElement.classList.toggle('paused',paused);$('#motion-toggle').textContent=paused?'▷':'Ⅱ';$('#motion-toggle').setAttribute('aria-pressed',paused);$('#motion-toggle').setAttribute('aria-label',paused?'Putar animasi':'Jeda animasi');}
$('#motion-toggle').onclick=()=>{paused=!paused;updateMotion();};updateMotion();
reduced.addEventListener('change',e=>{paused=e.matches;updateMotion();});

const fallback=[{id:'sunaryo',type:'exhibition',title:'Presentasi Tunggal Sunaryo : Tentang Ada',slug:'presentasi-tunggal-sunaryo-tentang-ada',startDate:'2026-04-16',endDate:'2026-05-31',room:'Ruang A, SSAS',image:'assets/exhibition.jpg',description:'Sebuah penelusuran tentang abstraksi: bentuk yang melepaskan diri dari acuan di alam nyata dan hadir sebagai rupa itu sendiri.'},{id:'seriosa',type:'program',title:'Seriosa Tembang Puitik Indonesia',slug:'seriosa-tembang-puitik-indonesia',date:'2026-04-17',room:'Ruang A, SSAS',image:'assets/program.jpg',description:'Program yang mempertemukan generasi muda dengan lagu klasik Seriosa Indonesia melalui rekaman digital, sebagai referensi untuk musik dan pendidikan.'}];
let events=[...fallback],filter='all';
const cleanText=t=>{const d=new DOMParser().parseFromString(String(t||''),'text/html');return d.body.textContent||'';};
const dateFormat=d=>{const t=new Date(d);return Number.isNaN(t.getTime())?'Tanggal belum tersedia':new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(t);};
function state(e){const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});const end=String(e.endDate||e.date||'').slice(0,10),start=String(e.startDate||e.date||'').slice(0,10);return end&&end<today?'Arsip':start>today?'Akan datang':'Berlangsung';}
function dateLabel(e){return e.endDate?`${dateFormat(e.startDate)} — ${dateFormat(e.endDate)}`:dateFormat(e.date);}
function sourceLink(e){return `https://selasarsunaryo.org/${e.type==='exhibition'?'pamerans':'programs'}/${encodeURIComponent(e.slug)}`;}
function imageURL(url,fallbackURL){try{const u=new URL(url,'https://api.selasarsunaryo.org');return u.protocol==='https:'?u.href:fallbackURL;}catch{return fallbackURL;}}
function render(){const grid=$('#event-grid');grid.replaceChildren();const list=events.filter(e=>filter==='all'||filter===e.type);$('.tabs button span').textContent=String(events.length).padStart(2,'0');if(!list.length){const p=document.createElement('p');p.textContent='Belum ada kegiatan dalam kategori ini. Lihat arsip resmi untuk informasi lainnya.';grid.append(p);return;}list.forEach(e=>{const card=document.createElement('button');card.className='event-card';card.setAttribute('aria-label',`Lihat detail ${e.title}`);const wrap=document.createElement('div');wrap.className='event-image';const img=document.createElement('img');img.src=e.image;img.alt=e.title;img.loading='lazy';img.onerror=()=>{img.onerror=null;img.src=e.type==='exhibition'?'assets/exhibition.jpg':'assets/program.jpg';};const badge=document.createElement('span');badge.className='event-badge';badge.textContent=state(e);const arrow=document.createElement('span');arrow.className='round-arrow';arrow.textContent='↗';wrap.append(img,badge,arrow);const info=document.createElement('div');info.className='event-info';const row=document.createElement('div');const type=document.createElement('span');type.textContent=e.type==='exhibition'?'Pameran':'Program';const date=document.createElement('span');date.textContent=dateLabel(e);row.append(type,date);const title=document.createElement('h3');title.textContent=e.title;const room=document.createElement('p');room.textContent=e.room||'Selasar Sunaryo Art Space';info.append(row,title,room);card.append(wrap,info);card.onclick=()=>openEvent(e);grid.append(card);});}
document.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{filter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',b===button);});render();});
function showDialog(dialog){dialog.showModal();document.body.style.overflow='hidden';}
function openEvent(e){$('#detail-image').src=e.image;$('#detail-image').alt=e.title;$('#detail-image').onerror=()=>{$('#detail-image').onerror=null;$('#detail-image').src=e.type==='exhibition'?'assets/exhibition.jpg':'assets/program.jpg';};$('#detail-type').textContent=`${e.type==='exhibition'?'PAMERAN':'PROGRAM'} / ${state(e).toUpperCase()}`;$('#detail-title').textContent=e.title;$('#detail-date').textContent=`${dateLabel(e)} · ${e.room||'SSAS'}`;$('#detail-desc').textContent=cleanText(e.description);$('#detail-link').href=sourceLink(e);showDialog($('#event-dialog'));}
document.querySelectorAll('dialog').forEach(dialog=>{dialog.querySelector('.dialog-close').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});dialog.addEventListener('close',()=>{document.body.style.overflow='';});});
render();
async function getFeed(path,type){const response=await fetch(`https://api.selasarsunaryo.org/${path}?page=1&limit=6&sortBy=createdAt&sortOrder=desc`,{signal:AbortSignal.timeout(9000),credentials:'omit'});if(!response.ok)throw Error('Feed unavailable');const body=await response.json();const items=body?.data?.items;if(!Array.isArray(items))throw Error('Invalid feed');return items.filter(e=>e.title&&e.slug).map(e=>({...e,title:cleanText(e.title),room:cleanText(e.room),type,image:imageURL(e.coverImage?.url,type==='exhibition'?'assets/exhibition.jpg':'assets/program.jpg')}));}
Promise.allSettled([getFeed('pamerans','exhibition'),getFeed('programs','program')]).then(results=>{events=results.flatMap((r,i)=>r.status==='fulfilled'?r.value:fallback.filter(e=>e.type===(i?'program':'exhibition')));const ok=results.every(r=>r.status==='fulfilled');$('#data-status').textContent=ok?'● Terhubung ke Selasar Sunaryo':results.some(r=>r.status==='fulfilled')?'Sebagian data tersimpan · 8 Okt 2026':'Data tersimpan · 8 Okt 2026';render();});

// The hero is an original Three.js sculpture built from closed 3D splines.
async function initArt(){try{
const THREE=await import('./assets/three.module.js');
const stage=$('#art-stage'),canvas=$('#art-canvas');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(33,1,.1,100);camera.position.set(0,0,8.4);
const env=document.createElement('canvas');env.width=1024;env.height=512;const ctx=env.getContext('2d');let gradient=ctx.createLinearGradient(0,0,1024,512);gradient.addColorStop(0,'#dae7ce');gradient.addColorStop(.25,'#827293');gradient.addColorStop(.43,'#eeecf6');gradient.addColorStop(.55,'#596966');gradient.addColorStop(.75,'#e7d9f6');gradient.addColorStop(1,'#a7be99');ctx.fillStyle=gradient;ctx.fillRect(0,0,1024,512);ctx.filter='blur(22px)';ctx.fillStyle='#fff';ctx.fillRect(140,20,110,350);ctx.fillRect(600,60,170,380);ctx.fillStyle='#262d38';ctx.fillRect(400,0,70,512);const environment=new THREE.CanvasTexture(env);environment.mapping=THREE.EquirectangularReflectionMapping;environment.colorSpace=THREE.SRGBColorSpace;const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromEquirectangular(environment).texture;
scene.add(new THREE.HemisphereLight(0xf8f5ff,0x809179,2));const light=new THREE.DirectionalLight(0xffffff,4);light.position.set(-3,5,4);scene.add(light);const fill=new THREE.PointLight(0xc6acf5,35);fill.position.set(3,-1,2);scene.add(fill);
const group=new THREE.Group();scene.add(group);const points=[];for(let i=0;i<160;i++){const t=i/160*Math.PI*2;const r=1.48+.35*Math.cos(3*t);points.push(new THREE.Vector3(r*Math.cos(2*t),r*Math.sin(2*t),.53*Math.sin(3*t)));}
const curve=new THREE.CatmullRomCurve3(points,true,'catmullrom',.5);const geometry=new THREE.TubeGeometry(curve,400,.32,24,true);
const material=new THREE.MeshPhysicalMaterial({color:0xff9dd9,metalness:.78,roughness:.18,iridescence:1,iridescenceIOR:1.5,iridescenceThicknessRange:[110,390],clearcoat:1,clearcoatRoughness:.12,envMapIntensity:1.7});
const sculpture=new THREE.Mesh(geometry,material);sculpture.rotation.set(.55,.15,-.5);sculpture.scale.set(1,1.13,1);group.add(sculpture);
const dustGeometry=new THREE.BufferGeometry(),positions=new Float32Array(50*3);for(let i=0;i<positions.length;i++)positions[i]=(Math.random()-.5)*7;dustGeometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const dust=new THREE.Points(dustGeometry,new THREE.PointsMaterial({color:0x767b70,size:.012,transparent:true,opacity:.38}));scene.add(dust);
let yaw=0,pitch=0,dragging=false,lastX=0,lastY=0,visible=true,last=0,elapsed=0;
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;}).observe(stage);
const resize=()=>{const {width,height}=stage.getBoundingClientRect();renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();};new ResizeObserver(resize).observe(stage);resize();
stage.addEventListener('pointerdown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;stage.setPointerCapture(e.pointerId);});stage.addEventListener('pointermove',e=>{if(dragging){yaw+=(e.clientX-lastX)*.009;pitch+=(e.clientY-lastY)*.006;lastX=e.clientX;lastY=e.clientY;}else{const r=stage.getBoundingClientRect();pitch=(e.clientY-r.top-r.height/2)*.0003;}});['pointerup','pointercancel','lostpointercapture'].forEach(name=>stage.addEventListener(name,()=>dragging=false));
document.querySelectorAll('[data-mood]').forEach(button=>button.onclick=()=>{const idx=Number(button.dataset.mood);material.color.setHex([0xff9dd9,0xa16bf5,0xdcfa6a][idx]);material.iridescence=[1,.8,.45][idx];document.querySelectorAll('[data-mood]').forEach(b=>{const selected=b.dataset.mood===button.dataset.mood;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',selected);});});
function animate(time){requestAnimationFrame(animate);const dt=Math.min((time-last)/1000,.05);last=time;if(!visible||document.hidden)return;const speed=Number($('#art-speed')?.value ?? 1);if(!paused){elapsed+=dt*speed;if(!dragging)yaw+=dt*.14*speed;}group.rotation.y+=(yaw-group.rotation.y)*.06;group.rotation.x+=(pitch-group.rotation.x)*.06;group.position.y=Math.sin(elapsed*.65)*.10;dust.rotation.y=elapsed*.015;renderer.render(scene,camera);}requestAnimationFrame(animate);stage.classList.add('loaded');
canvas.addEventListener('webglcontextlost',()=>{stage.classList.remove('loaded');$('.drag-hint').textContent='Studi bentuk / tampilan statis';});
}catch(error){console.warn('3D fallback enabled:',error);$('.drag-hint').textContent='Studi bentuk / tampilan statis';document.querySelectorAll('[data-mood]').forEach(b=>b.disabled=true);}}
initArt();

// Official Spline runtime demo, loaded only when explicitly opened.
let splineApp=null,splineLoading=false;
$('#open-spline').onclick=async()=>{showDialog($('#spline-dialog'));if(splineApp){splineApp.play();return;}if(splineLoading)return;splineLoading=true;$('#spline-status').hidden=false;$('#spline-status').textContent='Menyiapkan ruang 3D…';try{const {Application}=await import('https://esm.sh/@splinetool/runtime@1.9.82');const instance=new Application($('#spline-canvas'));await Promise.race([instance.load('https://prod.spline.design/6Wq1Q7YGyM-iab9i/scene.splinecode'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Timeout')),25000))]);splineApp=instance;$('#spline-status').hidden=true;if(!$('#spline-dialog').open)splineApp.stop();}catch(error){$('#spline-status').textContent='Ruang Spline belum dapat dimuat. Periksa koneksi lalu tutup dan buka kembali. Patung interaktif di halaman utama tetap bisa dimainkan.';console.warn('Spline unavailable',error);}finally{splineLoading=false;}};
$('#spline-dialog').addEventListener('close',()=>splineApp?.stop());

// Keep the Three.js sculpture useful beyond the hero: the playground moves the
// same live canvas into a larger, dedicated interaction space.
const artDialog = $('#art-dialog');
const artHome = $('#art-home');
const artMount = $('#art-mount');
const artStage = $('#art-stage');
const playground = $('#open-art');
if (playground && artDialog && artHome && artMount && artStage) {
  playground.onclick = () => {
    showDialog(artDialog);
    artMount.append(artStage);
  };
  artDialog.addEventListener('close', () => artHome.append(artStage));
}

const places = {
  kopi: {
    title: 'Kopi + udara segar', photo: 'assets/kopi.jpg',
    description: 'Satu cangkir, udara perbukitan, dan waktu yang tidak perlu diburu. Tempat buat ngobrol, bengong, atau duduk sendiri setelah melihat karya.',
    hours: 'Kopi Selasar buka setiap hari pukul 10.00–18.00 WIB.'
  },
  library: {
    title: 'Satu halaman lagi', photo: 'assets/library.jpg',
    description: 'Koleksi buku, katalog, jurnal, dan arsip seni yang bisa jadi titik awal untuk rasa ingin tahu berikutnya.',
    hours: 'Perpustakaan mengikuti jam kunjungan ruang seni: Selasa–Minggu, 10.00–17.00 WIB.'
  },
  shop: {
    title: 'Bawa pulang rasa', photo: 'assets/shop.jpg',
    description: 'Buku, karya, dan benda pilihan yang membawa sebagian kecil pengalaman Selasar pulang bersamamu.',
    hours: 'Cek ketersediaan dan informasi terbaru saat berkunjung.'
  }
};
document.querySelectorAll('[data-place]').forEach(card => card.onclick = () => {
  const place = places[card.dataset.place];
  if (!place) return;
  $('#place-photo').src = place.photo;
  $('#place-photo').alt = place.title;
  $('#place-title').textContent = place.title;
  $('#place-description').textContent = place.description;
  $('#place-hours').textContent = place.hours;
  showDialog($('#place-dialog'));
});

const surprise = $('#surprise');
if (surprise) surprise.onclick = () => {
  const choices = [...document.querySelectorAll('[data-mood]')];
  const target = choices[Math.floor(Math.random() * choices.length)];
  target?.click();
  for (let i = 0; i < 16; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti';
    piece.textContent = ['✳', '☺', '●', '✴'][i % 4];
    piece.style.left = `${innerWidth * (.2 + Math.random() * .6)}px`;
    piece.style.top = `${innerHeight * (.15 + Math.random() * .35)}px`;
    piece.style.setProperty('--dx', `${(Math.random() - .5) * 320}px`);
    piece.style.setProperty('--dy', `${120 + Math.random() * 300}px`);
    piece.style.setProperty('--r', `${(Math.random() - .5) * 500}deg`);
    document.body.append(piece);
    piece.addEventListener('animationend', () => piece.remove());
  }
};

document.querySelectorAll('[data-shape]').forEach(button => button.onclick = () => {
  document.querySelectorAll('[data-shape]').forEach(item => {
    const selected = item === button;
    item.classList.toggle('selected', selected);
    item.setAttribute('aria-pressed', selected);
  });
  const transforms = ['rotate(-8deg) scale(1)', 'rotate(13deg) scale(.91,1.13)', 'rotate(0deg) scale(1.16,.83)'];
  artStage.style.transform = transforms[Number(button.dataset.shape)] || '';
});

$('#rotate-art')?.addEventListener('click', () => {
  artStage.style.transform = `rotate(${(Number(artStage.dataset.turn || 0) + 90) % 360}deg)`;
  artStage.dataset.turn = String((Number(artStage.dataset.turn || 0) + 90) % 360);
});
$('#reset-art')?.addEventListener('click', () => {
  artStage.style.transform = '';
  artStage.dataset.turn = '0';
  document.querySelector('[data-shape="0"]')?.click();
  document.querySelector('[data-mood="0"]')?.click();
});

// Safari can show the decorative asterisk as a system emoji. Build it as CSS
// geometry instead, so the mobile artwork keeps the intended visual language.
const inflatable = $('.inflatable');
if (inflatable) {
  inflatable.replaceChildren();
  inflatable.setAttribute('aria-hidden', 'true');
  inflatable.style.cssText = [
    'width:min(76vw,430px)',
    'height:min(76vw,430px)',
    'font-size:0',
    'display:grid',
    'place-items:center',
    'border-radius:42% 58% 47% 53% / 54% 42% 58% 46%',
    'background:radial-gradient(circle at 29% 20%,#fff9 0 4%,transparent 12%),linear-gradient(145deg,#f5ff9f 0%,#a8f45b 26%,#26b96d 60%,#3c4bd3 100%)',
    'box-shadow:inset 19px 18px 27px #fff7,inset -23px -28px 38px #11386c8c,0 28px 52px #35105b78',
    'transform:rotate(-14deg)',
    'overflow:hidden'
  ].join(';');

  const ring = document.createElement('span');
  ring.style.cssText = 'width:59%;height:59%;border:clamp(12px,4vw,27px) solid #fff9;border-radius:50%;box-shadow:inset 0 0 0 clamp(9px,3vw,17px) #5933ca,0 0 0 clamp(8px,2vw,14px) #dcff65;transform:rotate(19deg)';
  const core = document.createElement('span');
  core.style.cssText = 'position:absolute;width:25%;aspect-ratio:1;border-radius:45% 55% 42% 58%;background:linear-gradient(145deg,#ffb4da,#f15b9b);box-shadow:inset 6px 6px 10px #fff8,inset -8px -8px 13px #8b215988,0 8px 15px #23063766;transform:rotate(21deg)';
  inflatable.append(ring, core);
}

// iOS renders several decorative Unicode glyphs as colourful system emoji.
// Normalize every current and future UI label to text symbols so the identity
// stays consistent across Safari, Chrome, and desktop browsers.
const textSymbols = {
  '✳': '+', '✴': '*', '☺': 'o', '☕': '+',
  '↗': '→', '↝': '→', '↔': '⇄', '↻': '⟳', '↺': '⟲',
  '●': '•', 'Ⅱ': '||', '✓': 'OK', '×': 'x'
};
const symbolPattern = new RegExp(`[${Object.keys(textSymbols).join('')}]`, 'g');
const normalizeSymbols = root => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    const next = node.nodeValue.replace(symbolPattern, character => textSymbols[character]);
    if (next !== node.nodeValue) node.nodeValue = next;
  });
};
normalizeSymbols(document.body);
new MutationObserver(records => records.forEach(record => {
  if (record.type === 'characterData') normalizeSymbols(record.target.parentElement || document.body);
  record.addedNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) normalizeSymbols(node.parentElement || document.body);
    if (node.nodeType === Node.ELEMENT_NODE) normalizeSymbols(node);
  });
})).observe(document.body, { childList: true, characterData: true, subtree: true });

// Use the supplied SSAS lock-up everywhere this legacy playground renders a mark.
document.querySelectorAll('.brand-symbol').forEach(mark => {
  const logo = document.createElement('img');
  logo.src = '/assets/ssas-logo.png';
  logo.alt = 'SSAS';
  logo.className = 'brand-logo';
  logo.style.cssText = 'width:76px;height:44px;object-fit:contain;object-position:left center;display:block';
  mark.replaceWith(logo);
});

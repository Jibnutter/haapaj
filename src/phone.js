import { STREETS_X, STREETS_Z, AVENUES, WORLD_SIZE, ROAD_WIDTH } from './config.js';
import { euro } from './shop.js';
import { NEEDS } from './needs.js';

// The phone: X takes it out and puts it away. It slides up in the bottom-right corner.
//   home  – clock, day, app icons, and your money along the bottom
//   Kartta (maps) – the town from above: streets, buildings, places, you (an arrow) and
//           your job's target. Zoom between the whole town and around you.
//   Keikat (jobs) – job offers to take, and the job you're on (jobs.js)
//   Health – your Health, Hunger, Thirst and Sanity as bars (needs.js)
// Click the apps and buttons, or use keys: 1 / 2 / 3 open the apps from home, Esc or
// Backspace goes back, and in Keikat 1–3 take an offer and C cancels the job.
//
//   Camera – the view becomes a zoomable viewfinder (camera-app.js); Photos – what you took
// deps: { wallet, clock (day/night state), jobs, needs, cameraApp, player(): { x, z, yaw }, colliders }

const PLACES = [
  { x: -28, z: -10.5, label: 'Home', icon: '🏠' },
  { x: -10, z: -23, label: 'S-market', icon: '🛒' },
  { x: 31, z: -9.5, label: 'Bike shop', icon: '🛵' },
  { x: 51, z: 51, label: 'Jumps', icon: '⛰' },
  { x: 6, z: -45, label: 'Pizzeria', icon: '🍕' },
  { x: 126, z: 175, label: 'Broker', icon: '🏢' },
  { x: 145, z: 185, label: 'House', icon: '🏡' },
  { x: 104, z: -38, label: 'Tower', icon: '🏙' },
  { x: -5.5, z: -46, label: 'Drugstore', icon: '💊' },
];

export function createPhone({ wallet, clock, jobs, needs, cameraApp, player, colliders }) {
  let open = false;
  let app = 'home'; // 'home' | 'map' | 'jobs'
  let zoomed = false;

  // ---- The phone body ----
  const phone = document.createElement('div');
  Object.assign(phone.style, {
    position: 'fixed', right: '24px', bottom: '20px', width: '280px', height: '560px', padding: '10px',
    borderRadius: '40px', background: 'linear-gradient(145deg, #2a2d33, #0d0e11)', boxSizing: 'border-box',
    boxShadow: '0 18px 50px rgba(0,0,0,0.55), inset 0 0 0 2px #3a3d44', transform: 'translateY(115%)',
    transition: 'transform 0.28s cubic-bezier(.2,.9,.3,1)', zIndex: '20', font: '14px system-ui, sans-serif', color: '#fff',
    userSelect: 'none',
  });
  const screen = document.createElement('div');
  Object.assign(screen.style, {
    position: 'relative', width: '100%', height: '100%', borderRadius: '31px', overflow: 'hidden',
    background: '#000', display: 'flex', flexDirection: 'column',
  });
  phone.appendChild(screen);
  document.body.appendChild(phone);

  const status = document.createElement('div');
  Object.assign(status.style, {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 20px 4px',
    fontSize: '12px', fontWeight: '600', position: 'relative', zIndex: '2',
  });
  const notch = document.createElement('div');
  Object.assign(notch.style, {
    position: 'absolute', top: '6px', left: '50%', transform: 'translateX(-50%)', width: '86px', height: '22px',
    borderRadius: '12px', background: '#000', zIndex: '3',
  });
  const body = document.createElement('div');
  Object.assign(body.style, { flex: '1', position: 'relative', display: 'flex', flexDirection: 'column', minHeight: '0' });
  const homeBar = document.createElement('div');
  Object.assign(homeBar.style, { height: '5px', width: '110px', margin: '6px auto 8px', borderRadius: '3px', background: 'rgba(255,255,255,0.7)' });
  screen.append(notch, status, body, homeBar);
  homeBar.style.cursor = 'pointer';
  homeBar.onclick = () => go('home');

  // ---- Screens ----
  const home = document.createElement('div');
  Object.assign(home.style, {
    position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column', alignItems: 'center',
    background: 'radial-gradient(circle at 30% 20%, #3b4fa8, #1b1440 55%, #0b0a18)',
  });
  home.innerHTML = `
    <div data-big-clock style="font-size:54px;font-weight:200;margin-top:28px;letter-spacing:1px"></div>
    <div data-day style="opacity:.8;margin-top:-2px"></div>
    <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:16px 22px;margin-top:40px;width:92%">
      ${appIcon('map', '🗺️', 'Maps', 'linear-gradient(145deg,#4cc66a,#1f8a4a)', '1')}
      ${appIcon('jobs', '💼', 'Jobs', 'linear-gradient(145deg,#ffb347,#e0602a)', '2')}
      ${appIcon('health', '❤️', 'Health', 'linear-gradient(145deg,#ff6b7a,#c2253a)', '3')}
      ${appIcon('camera', '📷', 'Camera', 'linear-gradient(145deg,#8e9aa8,#3d4752)', '4')}
      ${appIcon('photos', '🖼️', 'Photos', 'linear-gradient(145deg,#ffd36b,#f08a24)', '5')}
    </div>
    <div style="flex:1"></div>
    <div style="width:86%;margin-bottom:12px;padding:12px 14px;border-radius:18px;background:rgba(255,255,255,0.14);
      backdrop-filter:blur(8px);display:flex;justify-content:space-between;align-items:center">
      <span style="opacity:.85">Balance</span><b data-money style="font-size:20px"></b>
    </div>`;
  home.querySelectorAll('[data-app]').forEach((el) => (el.onclick = () => go(el.dataset.app)));

  const mapView = document.createElement('div');
  Object.assign(mapView.style, { position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column', background: '#1b2a1b' });
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = 520;
  mapCanvas.height = 760;
  Object.assign(mapCanvas.style, { width: '100%', flex: '1', minHeight: '0', display: 'block' });
  const mapBar = document.createElement('div');
  Object.assign(mapBar.style, { display: 'flex', gap: '8px', padding: '8px 10px', background: '#10161c', alignItems: 'center' });
  mapBar.innerHTML = `${button('back', '‹ Home')}<span style="flex:1;font-weight:700;text-align:center">Maps</span>${button('zoom', '🔍')}`;
  mapView.append(mapCanvas, mapBar);
  mapBar.querySelector('[data-btn=back]').onclick = () => go('home');
  mapBar.querySelector('[data-btn=zoom]').onclick = () => (zoomed = !zoomed);

  const jobsView = document.createElement('div');
  Object.assign(jobsView.style, { position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column', background: '#15171c' });
  const jobsList = document.createElement('div');
  Object.assign(jobsList.style, { flex: '1', overflowY: 'auto', padding: '6px 12px 12px' });
  const jobsBar = document.createElement('div');
  Object.assign(jobsBar.style, { display: 'flex', padding: '8px 10px', background: '#10161c', alignItems: 'center' });
  jobsBar.innerHTML = `${button('back', '‹ Home')}<span style="flex:1;font-weight:700;text-align:center">Jobs</span><span style="width:52px"></span>`;
  jobsBar.querySelector('[data-btn=back]').onclick = () => go('home');
  jobsView.append(jobsList, jobsBar);
  jobsList.addEventListener('click', (e) => {
    const take = e.target.closest('[data-take]');
    if (take) jobs.accept(Number(take.dataset.take));
    if (e.target.closest('[data-cancel]')) jobs.cancel();
  });

  // Health: four bars
  const healthView = document.createElement('div');
  Object.assign(healthView.style, { position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column', background: 'linear-gradient(#1c1418, #120d10)' });
  const healthList = document.createElement('div');
  Object.assign(healthList.style, { flex: '1', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '16px' });
  healthList.innerHTML = `<div style="font-size:24px;font-weight:700;margin:4px 0 2px">Health</div>
    ${NEEDS.map((n) => `<div>
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px">
        <span style="font-weight:600">${n.label}</span><span data-val="${n.key}" style="opacity:.8"></span></div>
      <div style="height:16px;border-radius:9px;background:rgba(255,255,255,0.1);overflow:hidden">
        <div data-bar="${n.key}" style="height:100%;width:50%;border-radius:9px;background:${n.color};transition:width .4s ease"></div></div>
      <div data-say="${n.key}" style="font-size:11px;opacity:.6;margin-top:4px"></div>
    </div>`).join('')}
    <div data-dizzy style="display:none;padding:8px 10px;border-radius:10px;background:rgba(166,107,255,0.18);font-size:13px">😵 You're dizzy – too much beer or smoking. It wears off.</div>
    <div style="font-size:11px;opacity:.5;line-height:1.5;margin-top:auto">Medicine from the drugstore heals you. Food for hunger,
      drinks for thirst. Beer, cigarettes, snus and coffee keep you sane.</div>`;
  const healthBar = document.createElement('div');
  Object.assign(healthBar.style, { display: 'flex', padding: '8px 10px', background: '#10161c', alignItems: 'center' });
  healthBar.innerHTML = `${button('back', '‹ Home')}<span style="flex:1;font-weight:700;text-align:center">Health</span><span style="width:52px"></span>`;
  healthBar.querySelector('[data-btn=back]').onclick = () => go('home');
  healthView.append(healthList, healthBar);
  const WORDS = {
    health: ['Dying', 'Hurt', 'Okay', 'Healthy'], hunger: ['Starving', 'Hungry', 'Peckish', 'Full'],
    thirst: ['Parched', 'Thirsty', 'Fine', 'Hydrated'], sanity: ['Losing it', 'On edge', 'Okay', 'Calm'],
  };
  function renderHealth() {
    healthList.querySelector('[data-dizzy]').style.display = needs.dizzy > 0 ? 'block' : 'none';
    for (const n of NEEDS) {
      const v = needs.values[n.key];
      healthList.querySelector(`[data-bar="${n.key}"]`).style.width = `${v}%`;
      healthList.querySelector(`[data-val="${n.key}"]`).textContent = `${Math.round(v)} %`;
      healthList.querySelector(`[data-say="${n.key}"]`).textContent = WORDS[n.key][v < 15 ? 0 : v < 40 ? 1 : v < 70 ? 2 : 3];
    }
  }

  // Photos: a grid of what you took with the camera; tap one to see it big (and save it)
  const photosView = document.createElement('div');
  Object.assign(photosView.style, { position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column', background: '#0b0b0d' });
  const photosList = document.createElement('div');
  Object.assign(photosList.style, { flex: '1', overflowY: 'auto', padding: '8px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '4px', alignContent: 'start' });
  const photoBig = document.createElement('div');
  Object.assign(photoBig.style, { position: 'absolute', inset: '0', background: '#000', display: 'none', flexDirection: 'column' });
  const photosBar = document.createElement('div');
  Object.assign(photosBar.style, { display: 'flex', padding: '8px 10px', background: '#10161c', alignItems: 'center' });
  photosBar.innerHTML = `${button('back', '‹ Home')}<span style="flex:1;font-weight:700;text-align:center">Photos</span><span style="width:52px"></span>`;
  photosBar.querySelector('[data-btn=back]').onclick = () => go('home');
  photosView.append(photosList, photosBar, photoBig);
  let photosShown = -1;
  function renderPhotos() {
    const list = cameraApp.photos;
    if (list.length === photosShown) return;
    photosShown = list.length;
    photosList.innerHTML = list.length
      ? list.map((p, i) => `<div data-photo="${i}" style="aspect-ratio:1;background:url(${p.url}) center/cover;border-radius:3px;cursor:pointer"></div>`).join('')
      : '<div style="grid-column:1/4;opacity:.6;text-align:center;margin-top:40px;font-size:13px">No photos yet.<br>Take some with the Camera app.</div>';
  }
  photosList.addEventListener('click', (e) => {
    const el = e.target.closest('[data-photo]');
    if (!el) return;
    const i = Number(el.dataset.photo);
    const p = cameraApp.photos[i];
    photoBig.innerHTML = `<div style="flex:1;display:flex;align-items:center;justify-content:center"><img src="${p.url}" style="width:100%"></div>
      <div style="text-align:center;font-size:12px;opacity:.7;padding:4px">${new Date(p.time).toLocaleString()} · ${p.zoom}×</div>
      <div style="display:flex;gap:8px;padding:8px 10px;background:#10161c">${button('close', '‹ Back')}<span style="flex:1"></span>
        <a href="${p.url}" download="kaarenlathi-${p.time}.jpg" style="${btnStyle('#2a2f38')};color:#fff;text-decoration:none">Save</a>
        <span data-btn="del" style="${btnStyle('#5a1f24')}">Delete</span></div>`;
    photoBig.style.display = 'flex';
    photoBig.querySelector('[data-btn=close]').onclick = () => { photoBig.style.display = 'none'; };
    photoBig.querySelector('[data-btn=del]').onclick = () => {
      cameraApp.photos.splice(i, 1);
      try { localStorage.setItem('haapajarvi.photos', JSON.stringify(cameraApp.photos)); } catch { /* not saved */ }
      photoBig.style.display = 'none';
      photosShown = -1;
    };
  });

  body.append(home, mapView, jobsView, healthView, photosView);

  function go(to) {
    app = to;
    home.style.display = app === 'home' ? 'flex' : 'none';
    mapView.style.display = app === 'map' ? 'flex' : 'none';
    jobsView.style.display = app === 'jobs' ? 'flex' : 'none';
    healthView.style.display = app === 'health' ? 'flex' : 'none';
    photosView.style.display = app === 'photos' ? 'flex' : 'none';
    if (app === 'photos') photoBig.style.display = 'none';
    if (app === 'camera') { // the phone goes up in front of you: the view is the viewfinder
      app = 'home';
      home.style.display = 'flex';
      if (open) toggle();
      cameraApp.open();
    }
  }
  // Putting the camera away brings the phone back, on the home screen
  cameraApp.onClose = () => { if (!open) toggle(); };
  go('home');

  function toggle() {
    open = !open;
    phone.style.transform = open ? 'translateY(0)' : 'translateY(115%)';
    if (open && document.pointerLockElement) document.exitPointerLock(); // so you can click it
  }

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyX') {
      toggle();
      return;
    }
    if (!open) return;
    if (e.code === 'Escape' || e.code === 'Backspace') {
      if (app === 'home') toggle();
      else go('home');
    } else if (app === 'home' && e.code === 'Digit1') go('map');
    else if (app === 'home' && e.code === 'Digit2') go('jobs');
    else if (app === 'home' && e.code === 'Digit3') go('health');
    else if (app === 'home' && e.code === 'Digit4') go('camera');
    else if (app === 'home' && e.code === 'Digit5') go('photos');
    else if (app === 'jobs' && /^Digit[1-3]$/.test(e.code)) jobs.accept(Number(e.code.slice(5)) - 1);
    else if (app === 'jobs' && e.code === 'KeyC') jobs.cancel();
    else if (app === 'map' && e.code === 'KeyZ') zoomed = !zoomed;
  });

  // ---- The map: a pre-drawn town, then you and the target on top each frame ----
  const base = drawTown(colliders);
  const ctx = mapCanvas.getContext('2d');

  function drawMap() {
    const W = mapCanvas.width;
    const H = mapCanvas.height;
    const me = player();
    const span = zoomed ? 170 : WORLD_SIZE * 1.02; // m across the width
    const scale = W / span;
    const cx = zoomed ? me.x : 0;
    const cz = zoomed ? me.z : 0;
    const toPx = (x, z) => [(x - cx) * scale + W / 2, (z - cz) * scale + H / 2];
    ctx.fillStyle = '#3d5a34';
    ctx.fillRect(0, 0, W, H);
    // The pre-drawn town covers the world at base.scale px per m
    const k = scale / base.scale;
    const [ox, oy] = toPx(-WORLD_SIZE / 2, -WORLD_SIZE / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base.canvas, ox, oy, base.canvas.width * k, base.canvas.height * k);
    // Places
    ctx.font = `${zoomed ? 22 : 16}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of PLACES) {
      const [px, py] = toPx(p.x, p.z);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(px, py, zoomed ? 15 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(p.icon, px, py + 1);
      if (zoomed) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.fillText(p.label, px, py + 26);
        ctx.font = '22px system-ui, sans-serif';
      }
    }
    // Job target (pulsing), clamped to the edge if it's off the map
    const target = jobs.target;
    if (target) {
      let [tx, ty] = toPx(target.x, target.z);
      tx = Math.min(W - 14, Math.max(14, tx));
      ty = Math.min(H - 14, Math.max(14, ty));
      const pulse = 1 + 0.25 * Math.sin(performance.now() / 180);
      ctx.fillStyle = `#${target.color.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.arc(tx, ty, 11 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // You: an arrow pointing where you're heading (+z faces down the map)
    const [mx, my] = toPx(me.x, me.z);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-me.yaw + Math.PI);
    ctx.fillStyle = '#2f8bff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, 11);
    ctx.lineTo(0, 5);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // North arrow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(W - 44, 10, 34, 34);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('N', W - 27, 28);
  }

  // ---- The jobs app ----
  let lastJobs = '';
  function renderJobs() {
    const job = jobs.job;
    const k = jobs.kinds;
    const card = (inner, accent) => `<div style="margin-top:10px;padding:11px 12px;border-radius:14px;background:#22252c;
      border-left:4px solid ${accent}">${inner}</div>`;
    const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
    let html = '';
    if (job) {
      const step = job.step === 'fuse' ? `💣 Blows in ${Math.max(0, job.fuse).toFixed(0)} s!` : job.step === 'pickup' ? k[job.kind].pickup : k[job.kind].dropoff;
      html += `<div style="font-size:12px;opacity:.6;margin-top:6px">IN PROGRESS</div>` + card(`
        <div style="font-weight:700">${k[job.kind].title}</div>
        <div style="opacity:.85;margin-top:3px">${step}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
          <b>€${job.pay}</b>${job.step === 'fuse' ? '' : `<span data-cancel style="${btnStyle('#3a3d45')}">Cancel (C)</span>`}
        </div>`, hex(k[job.kind].color));
    }
    html += `<div style="font-size:12px;opacity:.6;margin-top:14px">AVAILABLE</div>`;
    jobs.offers.forEach((o, i) => {
      const kind = k[o.kind];
      html += card(`
        <div style="display:flex;justify-content:space-between"><b>${kind.title}</b><b style="color:#7ee08a">€${o.pay}</b></div>
        <div style="font-size:12px;opacity:.75;margin-top:3px">${kind.blurb}</div>
        <div style="font-size:12px;opacity:.6;margin-top:5px">📍 ${(o.distance / 1000).toFixed(2)} km${o.time ? ` · ⏱ ${Math.round(o.time)} s` : ''}</div>
        <div style="text-align:right;margin-top:8px">${job ? '<span style="font-size:12px;opacity:.5">Finish your current job first</span>'
          : `<span data-take="${i}" style="${btnStyle(hex(kind.color))}">Take job (${i + 1})</span>`}</div>`, hex(kind.color));
    });
    if (html !== lastJobs) {
      jobsList.innerHTML = html;
      lastJobs = html;
    }
  }

  // Called every frame
  function update() {
    const h = clock.hour;
    const time = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
    status.innerHTML = `<span>${time}</span><span>▂▄▆ 4G ▮▮▮▯</span>`;
    if (!open) return;
    if (app === 'home') {
      home.querySelector('[data-big-clock]').textContent = time;
      home.querySelector('[data-day]').textContent = `Day ${clock.day} · Kaarenlathi`;
      home.querySelector('[data-money]').textContent = euro(wallet.money);
    } else if (app === 'map') {
      drawMap();
    } else if (app === 'jobs') {
      renderJobs();
    } else if (app === 'health') {
      renderHealth();
    } else if (app === 'photos') {
      renderPhotos();
    }
  }

  return { update, get open() { return open; } };
}

function appIcon(app, emoji, label, bg, key) {
  return `<div data-app="${app}" style="display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer">
    <div style="width:62px;height:62px;border-radius:16px;background:${bg};display:flex;align-items:center;justify-content:center;
      font-size:30px;box-shadow:0 6px 14px rgba(0,0,0,0.35)">${emoji}</div>
    <div style="font-size:12px">${label} <span style="opacity:.5">${key}</span></div></div>`;
}
function btnStyle(bg) {
  return `display:inline-block;padding:6px 12px;border-radius:10px;background:${bg};font-weight:700;font-size:12px;cursor:pointer`;
}
function button(name, label) {
  return `<span data-btn="${name}" style="${btnStyle('#2a2f38')};width:52px;text-align:center">${label}</span>`;
}

// The town from above, drawn once: grass, roads, sidewalks, avenues, buildings
function drawTown(colliders) {
  const scale = 3; // px per m
  const size = WORLD_SIZE * scale;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const px = (v) => (v + WORLD_SIZE / 2) * scale;
  ctx.fillStyle = '#5b8a4a';
  ctx.fillRect(0, 0, size, size);
  // Buildings (anything bigger than a tree)
  ctx.fillStyle = '#cfc6b4';
  ctx.strokeStyle = '#9d9583';
  ctx.lineWidth = 1;
  for (const c of colliders) {
    if (c.hw < 1.2 || c.hd < 1.2) continue;
    ctx.save();
    ctx.translate(px(c.x), px(c.z));
    ctx.rotate(-c.rot);
    ctx.fillRect(-c.hw * scale, -c.hd * scale, c.hw * 2 * scale, c.hd * 2 * scale);
    ctx.strokeRect(-c.hw * scale, -c.hd * scale, c.hw * 2 * scale, c.hd * 2 * scale);
    ctx.restore();
  }
  // Streets: a pale sidewalk band, then the road
  const road = (draw) => {
    ctx.strokeStyle = '#b9b6ae';
    ctx.lineWidth = (ROAD_WIDTH + 5) * scale;
    draw();
    ctx.strokeStyle = '#4a4a50';
    ctx.lineWidth = ROAD_WIDTH * scale;
    draw();
  };
  const line = (x0, z0, x1, z1) => () => {
    ctx.beginPath();
    ctx.moveTo(px(x0), px(z0));
    ctx.lineTo(px(x1), px(z1));
    ctx.stroke();
  };
  const e = WORLD_SIZE / 2;
  for (const x of STREETS_X) road(line(x, -e, x, e));
  for (const z of STREETS_Z) road(line(-e, z, e, z));
  for (const a of AVENUES) road(line(a.x0, a.z0, a.x1, a.z1));
  // Dirt jumps area
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(px(10), px(10), 80 * scale, 80 * scale);
  return { canvas, scale };
}

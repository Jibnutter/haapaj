// The phone's camera: the whole view becomes the viewfinder (frame corners, a focus box,
// a rule-of-thirds grid and the zoom). Scroll (or + / −) zooms from 1× to 10×, and the
// mouse turns slower the more you zoom. Space takes a photo (flash and a shutter click);
// photos are kept (localStorage, the last 24, made smaller) for the phone's Photos app.
// Esc or X puts the camera away (back to the phone's home screen). While filming you can't
// reach for, take or use things (F and G do nothing).
//
// createCameraApp({ camera, renderer, controls() → the orbit controls, lockable() → bool (first person: capture the mouse) })
//   → { open(), close(), update(dt), afterRender(), active, zoom, photos, onClose }

const MAX_ZOOM = 10;
const KEY = 'haapajarvi.photos';
const KEEP = 24;

export function createCameraApp({ camera, renderer, controls, lockable = () => false }) {
  let active = false;
  let zoom = 1;
  let targetZoom = 1;
  let baseFov = camera.fov;
  let setFov = null; // the fov we set last (to notice when the game changes it)
  let shoot = false;
  const photos = loadPhotos();
  const ui = createUi();
  const api = {
    photos,
    onClose: null,
    get active() { return active; },
    get zoom() { return active ? zoom : 1; },
    open() {
      active = true;
      zoom = targetZoom = 1;
      baseFov = camera.fov;
      setFov = null;
      controls().enableZoom = false; // the wheel zooms the camera app instead
      ui.show(true);
      if (lockable() && !document.pointerLockElement) renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); // look around right away
    },
    close() {
      if (!active) return;
      active = false;
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
      controls().enableZoom = true;
      ui.show(false);
      api.onClose?.();
    },
    update(dt) {
      if (!active) return;
      if (setFov !== null && Math.abs(camera.fov - setFov) > 0.01) baseFov = camera.fov; // first/third person changed it
      zoom += (targetZoom - zoom) * Math.min(1, dt * 10);
      camera.fov = baseFov / zoom;
      camera.updateProjectionMatrix();
      setFov = camera.fov;
      ui.zoom(zoom);
    },
    // Right after the frame is drawn: grab it if a photo was asked for
    afterRender() {
      if (!shoot) return;
      shoot = false;
      const src = renderer.domElement;
      const scale = Math.min(1, 640 / src.width);
      const c = document.createElement('canvas');
      c.width = Math.round(src.width * scale);
      c.height = Math.round(src.height * scale);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      photos.unshift({ url: c.toDataURL('image/jpeg', 0.82), zoom: Math.round(zoom * 10) / 10, time: Date.now() });
      photos.splice(KEEP);
      savePhotos(photos);
      ui.flash(photos[0].url);
      shutter();
    },
  };

  addEventListener('wheel', (e) => {
    if (!active) return;
    targetZoom = Math.min(MAX_ZOOM, Math.max(1, targetZoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
  }, { passive: true });
  // The camera's keys come first (capture), so X / Esc don't also reach the phone
  addEventListener('keydown', (e) => {
    if (!active) return;
    const c = e.code;
    if (c === 'Escape' || c === 'KeyX') api.close();
    else if (c === 'Equal' || c === 'NumpadAdd') targetZoom = Math.min(MAX_ZOOM, targetZoom * 1.25);
    else if (c === 'Minus' || c === 'NumpadSubtract') targetZoom = Math.max(1, targetZoom / 1.25);
    else if (c === 'Space') { if (!e.repeat) shoot = true; }
    else if (c === 'KeyF' || c === 'KeyG') { /* both hands are on the phone: no taking, eating or using things */ }
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // The shutter: a quick mechanical double click
  let audio = null;
  function shutter() {
    audio ??= new AudioContext();
    const c = audio;
    for (const [at, f, g] of [[0, 2600, 0.5], [0.07, 1800, 0.35]]) {
      const len = 0.03;
      const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
      const s = c.createBufferSource();
      s.buffer = b;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      const gain = c.createGain();
      gain.gain.value = g;
      s.connect(bp).connect(gain).connect(c.destination);
      s.start(c.currentTime + at);
    }
  }
  return api;
}

function loadPhotos() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(p) ? p.filter((x) => x && typeof x.url === 'string') : [];
  } catch {
    return [];
  }
}
function savePhotos(photos) {
  // Drop the oldest until it fits
  for (let n = photos.length; n > 0; n--) {
    try {
      localStorage.setItem(KEY, JSON.stringify(photos.slice(0, n)));
      return;
    } catch {
      // too big: try with fewer
    }
  }
}

// ---- The viewfinder ----
function createUi() {
  const style = document.createElement('style');
  style.textContent = `
    #viewfinder { position: fixed; inset: 0; pointer-events: none; z-index: 18; display: none; font: 600 13px system-ui, sans-serif; color: #fff;
      background: radial-gradient(ellipse at center, transparent 60%, rgba(0,0,0,0.35) 100%); }
    #viewfinder .grid { position: absolute; inset: 0; background:
      linear-gradient(to right, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.22) 33.33%, transparent calc(33.33% + 0.5px),
        transparent calc(66.66% - 0.5px), rgba(255,255,255,0.22) 66.66%, transparent calc(66.66% + 0.5px)),
      linear-gradient(to bottom, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.22) 33.33%, transparent calc(33.33% + 0.5px),
        transparent calc(66.66% - 0.5px), rgba(255,255,255,0.22) 66.66%, transparent calc(66.66% + 0.5px)); }
    #viewfinder .c { position: absolute; width: 44px; height: 44px; border: 3px solid rgba(255,255,255,0.9); }
    #viewfinder .focus { position: absolute; left: 50%; top: 50%; width: 70px; height: 70px; transform: translate(-50%, -50%);
      border: 2px solid #ffd60a; border-radius: 4px; box-shadow: 0 0 0 1px rgba(0,0,0,0.3); }
    #viewfinder .top { position: absolute; top: 18px; left: 50%; transform: translateX(-50%); display: flex; gap: 10px; align-items: center;
      padding: 5px 12px; border-radius: 14px; background: rgba(0,0,0,0.45); letter-spacing: 0.08em; }
    #viewfinder .dot { width: 9px; height: 9px; border-radius: 50%; background: #ff3b30; }
    #viewfinder .bottom { position: absolute; bottom: 26px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
      align-items: center; gap: 10px; }
    #viewfinder .zoom { padding: 6px 14px; border-radius: 16px; background: rgba(0,0,0,0.55); color: #ffd60a; font-size: 16px; }
    #viewfinder .ticks { position: relative; width: 260px; height: 14px; border-radius: 7px; background: rgba(0,0,0,0.4); }
    #viewfinder .knob { position: absolute; top: 2px; width: 10px; height: 10px; border-radius: 50%; background: #ffd60a; transform: translateX(-50%); }
    #viewfinder .hint { opacity: 0.8; font-weight: 500; text-shadow: 0 1px 2px #000; }
    #viewfinder .flash { position: absolute; inset: 0; background: #fff; opacity: 0; transition: opacity 0.35s ease-out; }
    #viewfinder .last { position: absolute; right: 28px; bottom: 28px; width: 92px; height: 58px; border-radius: 8px; border: 2px solid #fff;
      background: #000 center/cover; display: none; box-shadow: 0 4px 12px rgba(0,0,0,0.5); }
  `;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'viewfinder';
  const corner = (pos) => `<div class="c" style="${pos}"></div>`;
  root.innerHTML = `<div class="grid"></div>
    ${corner('left:5%;top:7%;border-right:0;border-bottom:0')}${corner('right:5%;top:7%;border-left:0;border-bottom:0')}
    ${corner('left:5%;bottom:7%;border-right:0;border-top:0')}${corner('right:5%;bottom:7%;border-left:0;border-top:0')}
    <div class="focus"></div>
    <div class="top"><span class="dot"></span>PHOTO</div>
    <div class="bottom"><div class="zoom">1.0×</div><div class="ticks"><div class="knob"></div></div>
      <div class="hint">Scroll or + / − to zoom · Space – take a photo · Esc – put the phone away</div></div>
    <div class="last"></div>
    <div class="flash"></div>`;
  document.body.appendChild(root);
  const zoomEl = root.querySelector('.zoom');
  const knob = root.querySelector('.knob');
  const flashEl = root.querySelector('.flash');
  const last = root.querySelector('.last');
  let shown = '';
  return {
    show(on) { root.style.display = on ? 'block' : 'none'; },
    zoom(z) {
      const text = `${z.toFixed(1)}×`;
      if (text !== shown) {
        shown = text;
        zoomEl.textContent = text;
        knob.style.left = `${(Math.log(z) / Math.log(MAX_ZOOM)) * 100}%`;
      }
    },
    flash(url) {
      flashEl.style.transition = 'none';
      flashEl.style.opacity = '0.85';
      requestAnimationFrame(() => {
        flashEl.style.transition = 'opacity 0.35s ease-out';
        flashEl.style.opacity = '0';
      });
      last.style.backgroundImage = `url(${url})`;
      last.style.display = 'block';
    },
  };
}

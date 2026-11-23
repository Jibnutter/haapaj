// The start screen: KAARENLATHI over the town in the rain, with Play and Lore.
// ↑/↓ (or W/S) choose, Enter or Space picks, Esc goes back from the lore. While it's open
// the game's own keys are blocked, and main.js flies the camera slowly over the town.
//
// onPlay(): called when you press Play (the screen fades out). clock: the day/night state,
// whose `flash` makes lightning.

const LORE = [
  ['Kaarenlathi', 'A small Finnish town that ended up on the wrong side of the map. Kaarenlathi lies cut off from the rest of Finland, surrounded on every side by Russia.'],
  ['After the Cold War', 'When the Cold War ended and the borders were drawn again, Russia let Finland keep the town, even though it sat a long way from the rest of the country. Nobody quite knows why. The old men at the S-market each have their own theory.'],
  ['The fence', 'The chain-link fence around the town is the border. Beyond it the forest is Russia. Nobody climbs it.'],
  ['Getting out', 'Leaving Kaarenlathi is hard. You need special permission, papers that take months, and a reason good enough for both sides of the border. Most people who are born here stay here.'],
  ['Crime', 'A town nobody can leave and nobody watches is a good place to do business. There is a lot of crime in Kaarenlathi now. Men in black hoodies stand on the corners and pay well for courier runs – and worse – as long as you don\'t ask what you\'re carrying.'],
  ['The mopeds', 'There is not much for young people to do inside the fence, so they ride. Moped culture is huge among the youngsters: everyone has one by fifteen and a bored-out cylinder by sixteen. The bike shop on the main street sells the parts, its garage fits them, and the dirt jumps south of the crossroads are where you find out if it was worth it.'],
];

export function createStartScreen({ onPlay, clock }) {
  let open = true;
  let view = 'menu'; // 'menu' | 'lore'
  let selected = 0;

  const style = document.createElement('style');
  style.textContent = `
    body[data-menu] > *:not(canvas):not(#start-screen) { visibility: hidden !important; }
    #start-screen { position: fixed; inset: 0; z-index: 100; display: flex; flex-direction: column; align-items: center;
      justify-content: center; color: #fff; font-family: system-ui, sans-serif; transition: opacity 1.2s ease;
      background: radial-gradient(ellipse at center, rgba(10,14,20,0.05) 30%, rgba(5,8,12,0.75) 100%); }
    #start-screen h1 { margin: 0; font: 800 clamp(48px, 10vw, 128px)/1 Georgia, 'Times New Roman', serif; letter-spacing: 0.12em;
      text-shadow: 0 0 40px rgba(120,170,255,0.35), 0 6px 30px rgba(0,0,0,0.8); }
    #start-screen .tag { margin-top: 10px; opacity: 0.75; letter-spacing: 0.35em; text-transform: uppercase; font-size: 14px; }
    #start-screen .menu { margin-top: 56px; display: flex; flex-direction: column; gap: 14px; align-items: center; }
    #start-screen button { all: unset; cursor: pointer; min-width: 220px; text-align: center; padding: 12px 28px; border-radius: 10px;
      font: 700 22px system-ui, sans-serif; letter-spacing: 0.2em; color: rgba(255,255,255,0.75);
      background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.15); transition: all 0.15s ease; }
    #start-screen button.on { color: #fff; background: rgba(120,170,255,0.22); border-color: rgba(160,200,255,0.7);
      box-shadow: 0 0 24px rgba(120,170,255,0.35); }
    #start-screen .hint { position: absolute; bottom: 22px; opacity: 0.55; font-size: 13px; letter-spacing: 0.1em; }
    #start-screen .lore { max-width: 640px; max-height: 62vh; overflow-y: auto; margin-top: 34px; padding: 22px 28px; border-radius: 14px;
      background: rgba(8,12,18,0.72); border: 1px solid rgba(255,255,255,0.12); line-height: 1.55; font-size: 16px; }
    #start-screen .lore h3 { margin: 16px 0 4px; font: 700 15px system-ui, sans-serif; letter-spacing: 0.18em; text-transform: uppercase;
      color: #9cc0ff; }
    #start-screen .lore h3:first-child { margin-top: 0; }
    #start-screen .lore p { margin: 0; opacity: 0.88; }
  `;
  document.head.appendChild(style);
  document.body.dataset.menu = '1';

  const root = document.createElement('div');
  root.id = 'start-screen';
  document.body.appendChild(root);

  function render() {
    if (view === 'menu') {
      root.innerHTML = `<h1>KAARENLATHI</h1><div class="tag">The isolated town of Finland</div>
        <div class="menu">${['PLAY', 'LORE'].map((label, i) => `<button data-i="${i}" class="${i === selected ? 'on' : ''}">${label}</button>`).join('')}</div>
        <div class="hint">↑ ↓ choose · Enter select</div>`;
    } else {
      root.innerHTML = `<h1 style="font-size:clamp(36px,6vw,72px)">KAARENLATHI</h1>
        <div class="lore">${LORE.map(([h, p]) => `<h3>${h}</h3><p>${p}</p>`).join('')}</div>
        <div class="menu" style="margin-top:22px"><button class="on" data-back>BACK (Esc)</button></div>`;
    }
  }
  render();

  root.addEventListener('pointermove', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b && Number(b.dataset.i) !== selected) {
      selected = Number(b.dataset.i);
      render();
    }
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) return back();
    const b = e.target.closest('button[data-i]');
    if (b) choose(Number(b.dataset.i));
  });

  function choose(i) {
    if (i === 0) play();
    else {
      view = 'lore';
      render();
    }
  }
  function back() {
    view = 'menu';
    render();
  }
  function play() {
    if (!open) return;
    open = false;
    root.style.opacity = '0';
    root.style.pointerEvents = 'none';
    delete document.body.dataset.menu;
    setTimeout(() => root.remove(), 1300);
    onPlay?.();
  }

  // While the menu is open, its keys are the only ones that do anything (this runs first,
  // in the capture phase, and stops the game's own key handlers)
  const keys = (e) => {
    if (!open) return;
    e.stopImmediatePropagation();
    if (e.type !== 'keydown') return;
    e.preventDefault();
    if (view === 'lore') {
      if (['Escape', 'Backspace', 'Enter', 'Space'].includes(e.code)) back();
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') selected = (selected + 1) % 2;
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') selected = (selected + 1) % 2;
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') return choose(selected);
    render();
  };
  addEventListener('keydown', keys, true);
  addEventListener('keyup', keys, true);

  // Lightning now and then, with thunder a moment later
  let nextFlash = 4 + Math.random() * 6;
  let flashT = -1;
  let audio = null;
  const startAudio = () => (audio ??= new AudioContext());
  addEventListener('pointerdown', startAudio, { once: true });
  addEventListener('keydown', startAudio, { once: true, capture: true });
  function thunder(delay) {
    if (!audio) return;
    const c = audio;
    const len = 3.5;
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
    const d = b.getChannelData(0);
    let v = 0;
    for (let i = 0; i < d.length; i++) {
      v = v * 0.985 + (Math.random() * 2 - 1) * 0.15; // brown-ish rumble
      d[i] = v * Math.min(1, i / (c.sampleRate * 0.15)) * Math.exp(-i / c.sampleRate * 1.1);
    }
    const src = c.createBufferSource();
    src.buffer = b;
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 320;
    const g = c.createGain();
    g.gain.value = 2.2;
    src.connect(low).connect(g).connect(c.destination);
    src.start(c.currentTime + delay);
  }

  function update(dt) {
    if (!open) {
      clock.flash = 0;
      return;
    }
    nextFlash -= dt;
    if (nextFlash <= 0) {
      flashT = 0;
      nextFlash = 8 + Math.random() * 12;
      thunder(0.6 + Math.random() * 1.6);
    }
    if (flashT >= 0) {
      flashT += dt;
      // Two quick flickers
      clock.flash = flashT < 0.08 ? 1 : flashT < 0.16 ? 0.2 : flashT < 0.26 ? 0.8 : Math.max(0, 0.8 - (flashT - 0.26) * 4);
      if (flashT > 0.5) {
        flashT = -1;
        clock.flash = 0;
      }
    }
  }

  return { update, get open() { return open; } };
}

import { BIKES } from './bikes.js';

// The garage menu: a list of the mopeds in bikes.js with their numbers.
// ↑/↓ (or W/S) browse and show each bike on the spot, Enter takes it, Esc keeps the one you had.
//
// onPreview(id) is called while browsing, onClose(id) when the menu closes with the bike
// you end up with.
export function createGarageMenu({ onPreview, onClose }) {
  const maxPower = Math.max(...BIKES.map((b) => b.power));
  const maxSpeed = Math.max(...BIKES.map((b) => b.topSpeed));

  const panel = document.createElement('div');
  Object.assign(panel.style, {
    position: 'fixed', top: '50%', right: '24px', transform: 'translateY(-50%)', width: '340px',
    padding: '16px', borderRadius: '10px', background: 'rgba(14,18,24,0.82)', color: '#fff',
    font: '14px system-ui, sans-serif', display: 'none', boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
  });
  document.body.appendChild(panel);

  let current = 0; // the bike you had when you drove in
  let selected = 0;
  let open = false;

  function bar(label, value, max, text) {
    const pct = Math.round((value / max) * 100);
    return `<div style="display:flex;align-items:center;gap:8px;margin-top:4px;font-size:12px">
      <span style="width:62px;opacity:.7">${label}</span>
      <span style="flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.15);overflow:hidden">
        <span style="display:block;height:100%;width:${pct}%;background:#4ea1ff"></span></span>
      <span style="width:64px;text-align:right;font-variant-numeric:tabular-nums">${text}</span></div>`;
  }

  function render() {
    const rows = BIKES.map((b, i) => {
      const active = i === selected;
      const swatch = b.paint ?? b.swatch ?? '#f4f4f4';
      return `<div style="padding:10px 12px;margin-top:8px;border-radius:8px;
          border:2px solid ${active ? '#4ea1ff' : 'transparent'};background:${active ? 'rgba(78,161,255,.14)' : 'rgba(255,255,255,.05)'}">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="width:12px;height:12px;border-radius:50%;background:${swatch};border:1px solid rgba(255,255,255,.5)"></span>
          <b style="font-size:15px">${b.name}</b>
          ${i === current ? '<span style="margin-left:auto;font-size:11px;opacity:.7">YOUR BIKE</span>' : ''}
        </div>
        ${active ? `<div style="font-size:12px;opacity:.8;margin:6px 0 2px">${b.blurb}</div>
          ${bar('Power', b.power, maxPower, `${(b.power / 735.5).toFixed(1)} hp`)}
          ${bar('Top speed', b.topSpeed, maxSpeed, `${Math.round(b.topSpeed * 3.6)} km/h`)}
          <div style="font-size:12px;opacity:.7;margin-top:4px">${b.pipe ? 'Expansion chamber' : 'Stock exhaust'}</div>` : ''}
      </div>`;
    }).join('');
    panel.innerHTML = `<div style="font-size:18px;font-weight:700;letter-spacing:.08em">GARAGE</div>
      <div style="font-size:12px;opacity:.7">Pick your moped</div>${rows}
      <div style="font-size:12px;opacity:.7;margin-top:12px">↑/↓ choose · Enter ride it · Esc keep yours</div>`;
  }

  function choose(i) {
    selected = (i + BIKES.length) % BIKES.length;
    onPreview(BIKES[selected].id);
    render();
  }

  function close(id) {
    open = false;
    panel.style.display = 'none';
    onClose(id);
  }

  return {
    get isOpen() { return open; },
    open(currentId) {
      current = Math.max(0, BIKES.findIndex((b) => b.id === currentId));
      selected = current;
      open = true;
      render();
      panel.style.display = 'block';
    },
    // Returns true if the key was used by the menu
    handleKey(code) {
      if (!open) return false;
      if (code === 'ArrowUp' || code === 'KeyW') choose(selected - 1);
      else if (code === 'ArrowDown' || code === 'KeyS') choose(selected + 1);
      else if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter') close(BIKES[selected].id);
      else if (code === 'Escape' || code === 'KeyE') {
        onPreview(BIKES[current].id);
        close(BIKES[current].id);
      }
      return true;
    },
  };
}

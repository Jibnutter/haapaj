// Your needs: Health, Hunger, Thirst and Sanity, 0–100 each (100 = fine), shown in the
// phone's Health app (phone.js). Saved between visits.
//
// Over game time (1 game hour = 20 s) hunger, thirst and sanity run down. Starving or
// dying of thirst costs health, and so does losing your mind; well fed and watered,
// health slowly comes back. Sleeping (a 12-hour jump of the clock) only costs half.
//
// What things do (apply(id)):
//   Health  – medicine from the drugstore (drugstore.js)
//   Hunger  – food
//   Thirst  – any drink except coffee
//   Sanity  – beer, cigarettes, snus and coffee (brewed at home)
//
// Too much beer or smoking (a buzz that wears off over a few game hours) makes you dizzy:
// the view sways and blurs (main.js). See `dizzy`.
//
// At 0 health you pass out and wake up at home (onCollapse), patched up a bit.
//
// createNeeds({ clock, onCollapse() → bool (true if it could happen now) })
//   → { values, apply(id) → text, update(dt) }

const KEY = 'haapajarvi.needs';
const PER_HOUR = { hunger: -1, thirst: -1.5, sanity: -0.625 };
// Too much beer or tobacco makes you dizzy: each adds to a buzz that wears off with time
const BUZZ = { beer: 1, cigs: 0.6, 'cigs-blue': 0.6, snus: 0.3, 'snus-mint': 0.3 };
const BUZZ_PER_HOUR = -0.4;
const DIZZY_FROM = 2.5; // buzz where it starts (about 3 beers, or 5 cigarettes in a row)
const DIZZY_FULL = 5.5;

export const EFFECTS = {
  // food
  rye: { hunger: 35 }, sausage: { hunger: 40 }, banana: { hunger: 20 }, chips: { hunger: 18 }, candy: { hunger: 12 },
  // drinks
  milk: { thirst: 35, hunger: 8 }, juice: { thirst: 35 }, soda: { thirst: 30 }, energy: { thirst: 25 },
  beer: { thirst: 15, sanity: 25 },
  // sanity
  'coffee-cup': { sanity: 20 }, cigs: { sanity: 15 }, 'cigs-blue': { sanity: 15 }, snus: { sanity: 12 }, 'snus-mint': { sanity: 12 },
  // medicine
  burana: { health: 25 }, panadol: { health: 20 }, vitamins: { health: 10 }, firstaid: { health: 60 },
  // don't
  oil: { health: -35 },
};
export const NEEDS = [
  { key: 'health', label: 'Health', color: '#e5484d', low: 'You\'re hurting – get some medicine from the drugstore.' },
  { key: 'hunger', label: 'Hunger', color: '#f5a524', low: 'You\'re starving – eat something.' },
  { key: 'thirst', label: 'Thirst', color: '#3b9eff', low: 'You\'re really thirsty – drink something.' },
  { key: 'sanity', label: 'Sanity', color: '#a66bff', low: 'You\'re losing it – a coffee, a beer or a smoke would help.' },
];

export function createNeeds({ clock, onCollapse }) {
  const values = load();
  let lastHour = null;
  let saveIn = 0;
  const warned = {};
  const toast = createToast();

  let buzz = 0;
  let wasDizzy = false;
  function apply(id) {
    if (BUZZ[id]) buzz += BUZZ[id];
    const fx = EFFECTS[id];
    if (!fx) return '';
    const parts = [];
    for (const [k, v] of Object.entries(fx)) {
      values[k] = clamp(values[k] + v);
      const n = NEEDS.find((x) => x.key === k);
      parts.push(`${n.label} ${v > 0 ? '+' : ''}${v}`);
    }
    save(values);
    return parts.join(' · ');
  }

  function update() {
    // Time passed on the game clock, in hours
    const now = clock.day * 24 + clock.hour;
    if (lastHour === null) lastHour = now;
    let hours = now - lastHour;
    lastHour = now;
    if (hours <= 0) return;
    if (hours > 1) hours *= 0.5; // a jump: you slept
    for (const [k, rate] of Object.entries(PER_HOUR)) values[k] = clamp(values[k] + rate * hours);
    buzz = Math.max(0, buzz + BUZZ_PER_HOUR * hours);
    const dizzy = api.dizzy > 0;
    if (dizzy && !wasDizzy) toast('Whoa… you feel dizzy. Maybe slow down.', '#a66bff');
    wasDizzy = dizzy;
    let health = 0;
    if (values.hunger <= 0) health -= 2;
    if (values.thirst <= 0) health -= 3;
    if (values.sanity <= 0) health -= 0.75;
    if (values.hunger > 40 && values.thirst > 40 && values.sanity > 20) health += 1.5;
    values.health = clamp(values.health + health * hours);

    // Warnings when something gets low
    for (const n of NEEDS) {
      if (values[n.key] < 20 && !warned[n.key]) {
        warned[n.key] = true;
        toast(n.low, n.color);
      }
      if (values[n.key] > 30) warned[n.key] = false;
    }
    if (values.health <= 0 && onCollapse()) {
      values.health = 35;
      values.hunger = Math.max(values.hunger, 30);
      values.thirst = Math.max(values.thirst, 30);
      values.sanity = Math.max(values.sanity, 25);
      save(values);
    }
    saveIn -= hours;
    if (saveIn <= 0) {
      saveIn = 0.5;
      save(values);
    }
  }

  const api = {
    values, apply, update,
    // 0 (fine) .. 1 (the room is spinning)
    get dizzy() { return Math.max(0, Math.min(1, (buzz - DIZZY_FROM) / (DIZZY_FULL - DIZZY_FROM))); },
  };
  return api;
}

const clamp = (v) => Math.max(0, Math.min(100, v));

function load() {
  const v = { health: 100, hunger: 80, thirst: 80, sanity: 70 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) for (const k of Object.keys(v)) if (Number.isFinite(saved[k])) v[k] = clamp(saved[k]);
  } catch {
    // fresh
  }
  return v;
}
function save(values) {
  try {
    localStorage.setItem(KEY, JSON.stringify(values));
  } catch {
    // not saved
  }
}

// A short note at the top-left when a need gets low
function createToast() {
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', top: '52px', left: '50%', transform: 'translateX(-50%)', padding: '8px 14px', borderRadius: '8px',
    background: 'rgba(20,20,24,0.88)', color: '#fff', font: '14px system-ui, sans-serif', pointerEvents: 'none',
    display: 'none', borderLeft: '5px solid', zIndex: '15',
  });
  document.body.appendChild(box);
  let timer = 0;
  return (text, color) => {
    box.textContent = text;
    box.style.borderLeftColor = color;
    box.style.display = 'block';
    clearTimeout(timer);
    timer = setTimeout(() => { box.style.display = 'none'; }, 5000);
  };
}

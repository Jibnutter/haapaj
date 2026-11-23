// Your money: one wallet shared by the shop (spending), jobs (earning) and the phone
// (showing it). Saved between visits (localStorage); new players start with START.

const KEY = 'haapajarvi.money'; // (the town's old name; kept so saved money isn't lost)
const START = 30; // €

function load() {
  try {
    const v = parseFloat(localStorage.getItem(KEY));
    return Number.isFinite(v) ? v : START;
  } catch {
    return START;
  }
}

export const wallet = {
  money: load(),
  // Adds (or with a negative amount, takes) money, rounded to cents, and saves it
  add(amount) {
    this.money = Math.round((this.money + amount) * 100) / 100;
    try {
      localStorage.setItem(KEY, String(this.money));
    } catch {
      // not saved; the game still works
    }
  },
};

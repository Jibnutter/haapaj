// The mopeds you can pick in the bike shop's garage: which 3D model, its paint and
// exhaust, and how the engine pulls.
//
//   model      – 3D model, see moped-models.js
//   paint      – color of the painted parts (null = the model's own colors)
//   swatch     – color shown in the garage menu when paint is null
//   pipe       – true: krm90/100 expansion chamber (mopo model only), false: the stock exhaust
//   power      – W, engine power at the rear wheel
//   drive      – N, most pull in first gear. Above ~1400 the front lifts by itself (wheelies)
//   topSpeed   – m/s, rev limit in top gear
export const BIKES = [
  {
    id: 'pain',
    name: 'Moped of Pain and Suffering',
    blurb: 'A tired old scooter with spoked wheels. Every ride is a lesson in patience.',
    model: 'pain', paint: null, swatch: '#1c1416', pipe: false, power: 3200, drive: 850, topSpeed: 11,
  },
  {
    id: 'stock50',
    name: 'Stock 50',
    blurb: 'Factory 50cc, just like it left the shop. Legal, sensible and slow.',
    model: 'mopo', paint: '#2f6fd6', pipe: false, power: 4500, drive: 1000, topSpeed: 12.5,
  },
  {
    id: 'krm90',
    name: 'KRM 90',
    blurb: 'Bored out to 90cc with the krm expansion chamber. The all-rounder.',
    model: 'mopo', paint: null, pipe: true, power: 11000, drive: 1400, topSpeed: 25,
  },
  {
    id: 'red100',
    name: 'Punainen 100',
    blurb: '100cc and a big carb. Lifts the front by itself in first gear.',
    model: 'mopo', paint: '#c62a20', pipe: true, power: 14500, drive: 1550, topSpeed: 27,
  },
  {
    id: 'yojuna',
    name: 'Yöjuna',
    blurb: 'All black, with long gearing for the highway. Slow off the line, fast at the top.',
    model: 'mopo', paint: '#26272b', pipe: true, power: 13000, drive: 1150, topSpeed: 32,
  },
];

export const DEFAULT_BIKE = 'krm90';

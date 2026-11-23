// The mopeds you can pick in the bike shop's garage. They all use the same 3D model;
// what differs is the paint, the exhaust and how the engine pulls.
//
//   paint      – color of the painted parts (null = the model's own white)
//   pipe       – true: krm90/100 expansion chamber, false: the stock exhaust
//   power      – W, engine power at the rear wheel
//   drive      – N, most pull in first gear. Above ~1400 the front lifts by itself (wheelies)
//   topSpeed   – m/s, rev limit in top gear
export const BIKES = [
  {
    id: 'stock50',
    name: 'Stock 50',
    blurb: 'Factory 50cc, just like it left the shop. Legal, sensible and slow.',
    paint: '#2f6fd6', pipe: false, power: 4500, drive: 1000, topSpeed: 12.5,
  },
  {
    id: 'krm90',
    name: 'KRM 90',
    blurb: 'Bored out to 90cc with the krm expansion chamber. The all-rounder.',
    paint: null, pipe: true, power: 11000, drive: 1400, topSpeed: 25,
  },
  {
    id: 'red100',
    name: 'Punainen 100',
    blurb: '100cc and a big carb. Lifts the front by itself in first gear.',
    paint: '#c62a20', pipe: true, power: 14500, drive: 1550, topSpeed: 27,
  },
  {
    id: 'yojuna',
    name: 'Yöjuna',
    blurb: 'All black, with long gearing for the highway. Slow off the line, fast at the top.',
    paint: '#26272b', pipe: true, power: 13000, drive: 1150, topSpeed: 32,
  },
];

export const DEFAULT_BIKE = 'krm90';

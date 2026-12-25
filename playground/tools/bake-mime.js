/* Rehearses the full mime (1600 control steps, 16 chunks of 100, as in the authors' Mime.ipynb)
   and writes js/tracks-data.js with the mime and the two honest hoppers. The run takes some minutes.
   All tracks are baked, because the walk is chaotic: a browser that rounds differently can make a hopper fall.
   Usage: node tools/bake-mime.js [weight] [rate] [iterations] [seed] [output file] */
const fs = require('fs'), path = require('path');
global.self = global;
const js = path.join(__dirname, '..', 'js');
require(path.join(js, 'hill-data.js'));
const Hill = require(path.join(js, 'hill.js')), Engine = require(path.join(js, 'engine.js'));
const [weight = 60, rate = 0.05, iterations = 900, seed = 0, out = path.join(js, 'tracks-data.js')] = process.argv.slice(2);
const hill = Hill.createHill(self.HILL_DATA), rand = Engine.rng(+seed), track = [];
let s = Hill.start();
for (let chunk = 0; chunk < 16; chunk++) {
  const r = hill.rehearsal(s, 100, rand, { iterations: +iterations, rate: +rate, weight: +weight });
  for (let i = 0; i < iterations; i++) r.iterate();
  track.push(...hill.roll(s, { schedule: r.best.schedule, steps: 100 }));
  s = track[track.length - 1];
}
const heavy = track.filter(f => f.errHeavy < f.errLight).length / track.length;
const height = Math.min(...track.map(f => f.x[19] - Math.tan(Hill.THETA) * f.x[0]));
console.log({ weight, rate, seed, endX: s.x[0].toFixed(1), heavyCloser: heavy.toFixed(2), lowestHead: height.toFixed(1),
  meanGap: (track.reduce((z, f) => z + f.errLight - f.errHeavy, 0) / track.length).toFixed(3) });
const pack = t => ({
  x: t.map(f => Array.from(f.x, v => +v.toFixed(2))),
  v: t.map(f => Array.from(f.v, v => +v.toFixed(2))),
  e: t.map(f => [+f.errLight.toFixed(4), +f.errHeavy.toFixed(4)]),
});
fs.writeFileSync(out, 'self.TRACK_DATA = ' + JSON.stringify({
  light: pack(hill.roll(Hill.start(), { steps: track.length })),
  heavy: pack(hill.roll(Hill.start(), { controller: 'heavy', box: Hill.HEAVY, steps: track.length })),
  mime: pack(track),
}) + ';\n');

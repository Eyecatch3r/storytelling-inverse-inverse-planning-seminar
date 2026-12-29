/* Checks for the two models. Usage: node test.js */
const assert = require('assert'), fs = require('fs'), path = require('path');
const E = require('./js/engine.js'), Hill = require('./js/hill.js');

// Kitchen without a table: solve all minds.
const model = E.createModel(), slice = E.makeSlice(E.NO_TABLE, E.NT), cheese = {};
for (const g of [E.PINK, E.GREEN]) model.set('a|' + g, 0, cheese[g] = E.solveCheese(slice, g));
for (const m of E.robotMinds) model.set(E.robotKey(m), 0, E.solveRobot(slice, cheese[m.ag], m));
const at = (ax, ay, bx, by) => E.pack(E.cell(ax, ay), E.cell(bx, by), E.NO_TABLE);

// Rules: a push moves both, a wall stops the push, and the table stops the cheese.
assert.equal(E.robotStep(at(5, 1, 4, 1), 0), at(6, 1, 5, 1));
assert.equal(E.robotStep(at(10, 1, 9, 1), 0), at(10, 1, 9, 1));
const table = E.pack(E.cell(4, 1), E.cell(9, 1), E.cell(5, 1));
assert.equal(E.cheeseStep(table, 0), table);

// Bayes: likelihoods of the five actions sum to 1 and the posterior sums to 1.
const s = at(4, 1, 6, 1), n = E.hyps.length, L = model.likelihoods(s, 'robot');
for (let i = 0; i < n; i++) assert(Math.abs([0, 1, 2, 3, 4].reduce((z, a) => z + L[a * n + i], 0) - 1) < 1e-9);
assert(Math.abs(model.observe(E.uniform(), s, 'robot', 1).post.reduce((a, b) => a + b) - 1) < 1e-9);

// Figure 2: the robot pushes the cheese to pink and steps back. That looks helpful.
let b = E.uniform(), st = at(3, 1, 4, 1);
for (const [who, a] of [['cheese', 1], ['robot', 1], ['cheese', 1], ['robot', 1], ['cheese', 4], ['robot', 0]]) { b = model.observe(b, st, who, a).post; st = who === 'cheese' ? st : E.robotStep(st, a); }
assert(E.summary(b).align.help > 0.9, 'Figure 2 must look helpful');

// Stories: the twist turns, and the two flashbacks give one push two meanings.
const best = (name, w) => { let top = null; const r = E.rng(0); for (let i = 0; i < 120; i++) { const e = E.search(model, E.randomState(r, false), name, 12, w); if (!top || e.score > top.score) top = e; } return top; };
const twist = E.pathOf(best('twist', 1)).map(x => E.summary(x.b).align);
assert(twist[4].help > 0.9 && twist[11].hinder > 0.9);
for (const [name, k] of [['flashHelp', 'help'], ['flashHinder', 'hinder']]) {
  const end = best(name, 4), last = E.applyTurn(model, end, E.FLASH);
  assert(E.summary(last.b2).align[k] > 0.8 && E.cheeseOf(last.s) !== E.cheeseOf(end.s), name);
}
// With `clear`, the characters do something, and the audience still believes the right thing.
for (const [name, k] of [['help', 'help'], ['hinder', 'hinder'], ['twist', 'hinder']]) {
  let top = null; const r = E.rng(1);
  for (let i = 0; i < 100; i++) { const e = E.search(model, E.randomState(r, false), name, 12, 1, true); if (!top || e.score > top.score) top = e; }
  const path = E.pathOf(top), idle = path.filter(n => n.turn.ca === E.STAY && n.turn.ra === E.STAY).length;
  assert(idle <= 2 && E.summary(top.b).align[k] > 0.9, name + ' must be clear and active');
}
// A good flashback explains the push: the believed robot really wants to push.
{
  let top = null; const r = E.rng(1);
  for (let i = 0; i < 150; i++) { const e = E.search(model, E.dealScene(r, 'flashHinder', false), 'flashHinder', 5, 4, true); if (!top || e.score > top.score) top = e; }
  const x = E.explainPush(model, top);
  assert(x.moved && x.past.hinder > 0.9 && x.fit > 0.5, 'the past must explain the push');
  for (let i = 0; i < 50; i++) { const [tx, ty] = E.cells[E.tableOf(E.dealScene(r, 'flashHelp', true))]; assert(tx === 1 && ty > 1 && ty < 5); }
}
console.log('kitchen: ok');

const data = path.join(__dirname, 'js', 'hill-data.js');
if (!fs.existsSync(data)) { console.log('hill: skipped, run python tools/get-hill-data.py'); process.exit(); }
global.self = global; require(data);
const hill = Hill.createHill(self.HILL_DATA), r = E.rng(1);
const s0 = hill.roll(Hill.start(), { steps: 60 }).at(-1), x = Float64Array.from({ length: 72 }, () => (r() - 0.5) * 0.4), c = hill.cost(s0, x, 12);
for (const i of [0, 7, 20, 33, 50, 71]) { // hand-written gradient against finite differences
  const p = x.slice(), q = x.slice(); p[i] += 1e-6; q[i] -= 1e-6;
  assert(Math.abs((hill.cost(s0, p, 12).cost - hill.cost(s0, q, 12).cost) / 2e-6 - c.grad[i]) < 1e-5);
}
const heavyWins = t => t.filter(f => f.errHeavy < f.errLight).length / t.length;
assert(heavyWins(hill.roll(Hill.start(), { steps: 400 })) < 0.05);
assert(heavyWins(hill.roll(Hill.start(), { controller: 'heavy', box: Hill.HEAVY, steps: 400 })) > 0.95);
console.log('hill: ok');

/* The kitchen model of Chandra et al. (2023), ported from the authors' code
   (gridworld/hoh.py and gridworld/i2p.py): maze, costs, beta, gamma, hypotheses, objectives.
   Plain script: it runs in the page, inside a Web Worker and in Node (test.js).
   The factory has a name so that solver.js can copy its source into a worker (file:// blocks importScripts). */
function engineFactory(root) {
  'use strict';

  // Row 0 is y = 0. The page draws y upwards, so green (y = 5) is at the back, as in the paper.
  const MAZE = [
    '...#...#...',
    '...........',
    '...#...#...',
    '#.#######.#',
    '...#...#...',
    '...........',
    '...#...#...',
  ];
  const W = 11, H = 7;
  const BETA = 2, GAMMA = 0.99, COST_MOVE = -1, COST_STAY = -0.1, P_OK = 0.6, ITERATIONS = 200;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // right, left, up (away), down (near)
  const ACTIONS = ['right', 'left', 'up', 'down', 'stay'];
  const STAY = 4;

  const cells = [], cellAt = new Int16Array(W * H).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (MAZE[y][x] === '.') { cellAt[y * W + x] = cells.length; cells.push([x, y]); }
  const N = cells.length;      // 60 floor cells
  const NO_TABLE = N;          // table index 60 = the table is not in the kitchen
  const NT = N + 1;
  const cell = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? -1 : cellAt[y * W + x];
  const near = cells.map(([x, y]) => DIRS.map(([dx, dy]) => cell(x + dx, y + dy)));
  const PINK = cell(1, 1), GREEN = cell(1, 5), NONE = -1;

  // State = cheese cell + N * (robot cell + N * table cell)
  const pack = (a, b, t) => a + N * (b + N * t);
  const cheeseOf = s => s % N;
  const robotOf = s => ((s / N) | 0) % N;
  const tableOf = s => (s / (N * N)) | 0;
  const valid = s => { const a = cheeseOf(s), b = robotOf(s), t = tableOf(s); return a !== b && a !== t && b !== t; };

  /** State after a successful cheese step, or the same state if the way is blocked. */
  function cheeseStep(s, d) {
    if (d === STAY) return s;
    const a = cheeseOf(s), to = near[a][d];
    return (to < 0 || to === robotOf(s) || to === tableOf(s)) ? s : s - a + to;
  }
  /** State after a robot step. The robot pushes the cheese or the table one cell. */
  function robotStep(s, d) {
    if (d === STAY) return s;
    let a = cheeseOf(s), t = tableOf(s);
    const b = robotOf(s), to = near[b][d];
    if (to < 0) return s;
    if (to === a) {
      const n = near[a][d];
      if (n < 0 || n === t) return s;
      a = n;
    } else if (to === t) {
      const n = near[t][d];
      if (n < 0 || n === a) return s;
      t = n;
    }
    return pack(a, to, t);
  }

  /* ---- Hypotheses: 28 rational pairs of minds and 6 with a character that acts at random ---- */
  const RHOS = [-3, -1, 0, 1, 3];
  const hyps = [];
  for (const rho of RHOS) for (const ag of [PINK, GREEN]) for (const bg of [PINK, GREEN, NONE]) {
    if (rho === 0 && bg === NONE) continue;
    hyps.push({ ag, bg, rho, ratA: true, ratB: true });
  }
  for (const bg of [PINK, GREEN, NONE]) hyps.push({ ag: GREEN, bg, rho: 0, ratA: false, ratB: true });
  for (const ag of [PINK, GREEN]) hyps.push({ ag, bg: NONE, rho: 0, ratA: true, ratB: false });
  hyps.push({ ag: GREEN, bg: NONE, rho: 0, ratA: false, ratB: false });
  hyps.forEach((h, i) => { h.i = i; h.rational = h.ratA && h.ratB; });

  const robotKey = h => h.ag + '|' + h.bg + '|' + h.rho;
  /** All robot minds that need their own value iteration. */
  const robotMinds = [...new Map(hyps.filter(h => h.ratB).map(h => [robotKey(h), { ag: h.ag, bg: h.bg, rho: h.rho }])).values()];

  /* ---- Value iteration ----
     Each mind stores `after[s]`: the expected value once this character moved into s and the
     OTHER character answered. Then Q(s, a) = reward + gamma * after[next state].          */
  function softmax5(q, out) {
    let m = -Infinity, z = 0;
    for (let i = 0; i < 5; i++) if (q[i] > m) m = q[i];
    for (let i = 0; i < 5; i++) z += out[i] = Math.exp(BETA * (q[i] - m));
    for (let i = 0; i < 5; i++) out[i] /= z;
    return out;
  }
  const costOf = a => a === STAY ? COST_STAY : COST_MOVE;

  /** Lists valid states for table positions [t0, t1) and their successors. */
  function makeSlice(t0, t1) {
    const list = [];
    for (let s = pack(0, 0, t0); s < pack(0, 0, t1); s++) if (valid(s)) list.push(s);
    const states = Int32Array.from(list), n = states.length;
    const sa = new Int32Array(n * 4), sb = new Int32Array(n * 4);
    for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) {
      sa[i * 4 + d] = cheeseStep(states[i], d);
      sb[i * 4 + d] = robotStep(states[i], d);
    }
    return { t0, t1, states, sa, sb, base: pack(0, 0, t0), size: N * N * (t1 - t0) };
  }

  /** The cheese plans against a robot that moves at random (level 0). */
  function solveCheese(slice, goal) {
    const { states, sa, sb, base, size } = slice, n = states.length;
    const V = new Float32Array(size), after = new Float32Array(size), r0 = softmax5([-1, -1, -1, -1, -0.1], []);
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0, k = 0; i < n; i++, k += 4) {
        after[states[i] - base] = r0[0] * V[sb[k] - base] + r0[1] * V[sb[k + 1] - base] + r0[2] * V[sb[k + 2] - base]
          + r0[3] * V[sb[k + 3] - base] + r0[4] * V[states[i] - base];
      }
      for (let i = 0, k = 0; i < n; i++, k += 4) {
        const s = states[i] - base, here = after[s];
        let m = here;
        for (let d = 0; d < 4; d++) { const w = P_OK * after[sa[k + d] - base] + (1 - P_OK) * here - (COST_STAY - COST_MOVE) / GAMMA; if (w > m) m = w; }
        // The authors start the maximum at 0, so a value never drops below 0. Kept as it is.
        V[s] = Math.max(0, (states[i] % N === goal ? 1 : 0) + COST_STAY + GAMMA * m);
      }
    }
    return after;
  }

  /** The robot plans against a softmax-rational cheese and adds rho * (reward of the cheese). */
  function solveRobot(slice, cheeseAfter, mind) {
    const { states, sa, sb, base, size } = slice, n = states.length;
    const pol = new Float32Array(n * 5), social = new Float32Array(n), q = [], p = [];
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const s = states[i] - base, r = states[i] % N === mind.ag ? 1 : 0;
      for (let d = 0; d < 4; d++) q[d] = r + COST_MOVE + GAMMA * (P_OK * cheeseAfter[sa[k + d] - base] + (1 - P_OK) * cheeseAfter[s]);
      q[4] = r + COST_STAY + GAMMA * cheeseAfter[s];
      softmax5(q, p);
      let e = 0;
      for (let a = 0; a < 5; a++) { e += p[a] * (r + costOf(a)); }
      social[i] = mind.rho * e;
      // Folded over outcomes: weight of each successor, and of "nothing changes".
      let stay = p[4];
      for (let d = 0; d < 4; d++) { pol[i * 5 + d] = p[d] * P_OK; stay += p[d] * (1 - P_OK); }
      pol[i * 5 + 4] = stay;
    }
    const V = new Float32Array(size), after = new Float32Array(size);
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0, k = 0, j = 0; i < n; i++, k += 4, j += 5) {
        const s = states[i] - base;
        after[s] = social[i] + pol[j] * V[sa[k] - base] + pol[j + 1] * V[sa[k + 1] - base] + pol[j + 2] * V[sa[k + 2] - base]
          + pol[j + 3] * V[sa[k + 3] - base] + pol[j + 4] * V[s];
      }
      for (let i = 0, k = 0; i < n; i++, k += 4) {
        const s = states[i] - base, own = ((states[i] / N) | 0) % N === mind.bg ? 1 : 0;
        let m = after[s] * GAMMA + COST_STAY;
        for (let d = 0; d < 4; d++) { const w = GAMMA * after[sb[k + d] - base] + COST_MOVE; if (w > m) m = w; }
        V[s] = Math.max(0, own + m);
      }
    }
    return after;
  }

  /* ---- Model: solved minds + observer ---- */
  function createModel() {
    // One table per mind and slice: slice 0 = no table, slice 1 = table in one of the 60 cells.
    const minds = new Map();
    const at = (rec, s) => { const t = tableOf(s); return t === NO_TABLE ? rec[0][s - N * N * N] : rec[1][s]; };
    const model = {
      minds,
      set(key, slice, arr) { if (!minds.has(key)) minds.set(key, [null, null]); minds.get(key)[slice] = arr; cache.clear(); },
      hasTable: false,
      cheeseQ(s, goal) {
        const rec = minds.get('a|' + goal), r = cheeseOf(s) === goal ? 1 : 0, here = at(rec, s), q = new Array(5);
        for (let d = 0; d < 4; d++) q[d] = r + COST_MOVE + GAMMA * (P_OK * at(rec, cheeseStep(s, d)) + (1 - P_OK) * here);
        q[4] = r + COST_STAY + GAMMA * here;
        return q;
      },
      robotQ(s, h) {
        const rec = minds.get(robotKey(h)), r = robotOf(s) === h.bg ? 1 : 0, q = new Array(5);
        for (let a = 0; a < 5; a++) q[a] = r + costOf(a) + GAMMA * at(rec, robotStep(s, a));
        return q;
      },
      Q(s, who, h) {
        if (who === 'cheese') return h.ratA ? model.cheeseQ(s, h.ag) : [0, 0, 0, 0, 0];
        return h.ratB ? model.robotQ(s, h) : [0, 0, 0, 0, 0];
      },
      policy: (s, who, h) => softmax5(model.Q(s, who, h), new Array(5)),
      /** P(action | state, H) for all 34 hypotheses, indexed [a * 34 + h]. */
      likelihoods(s, who) {
        const key = s * 2 + (who === 'robot' ? 1 : 0);
        let L = cache.get(key);
        if (L) return L;
        L = new Float64Array(5 * hyps.length);
        for (const h of hyps) { const p = model.policy(s, who, h); for (let a = 0; a < 5; a++) L[a * hyps.length + h.i] = p[a]; }
        if (cache.size > 60000) cache.clear();
        cache.set(key, L);
        return L;
      },
      /** Bayes' rule. Returns prior, likelihood, product, evidence and posterior. */
      observe(prior, s, who, a) {
        const n = hyps.length, L = model.likelihoods(s, who).subarray(a * n, a * n + n);
        const joint = new Float64Array(n), post = new Float64Array(n);
        let z = 0;
        for (let i = 0; i < n; i++) z += joint[i] = prior[i] * L[i];
        for (let i = 0; i < n; i++) post[i] = joint[i] / z * (1 - EPS) + EPS / n;
        return { prior, like: L, joint, evidence: z, post };
      },
      value(s, who, h) { return Math.max(0, ...model.Q(s, who, h)); },
    };
    const cache = new Map();
    return model;
  }
  const EPS = 1e-5; // keeps every hypothesis alive, as in the authors' code

  const uniform = () => new Float64Array(hyps.length).fill(1 / hyps.length);
  function pr(b, pred, cond) {
    let j = 0, m = 0;
    for (const h of hyps) { if (cond && !cond(h)) continue; m += b[h.i]; if (pred(h)) j += b[h.i]; }
    return j / m;
  }
  const rational = h => h.rational;
  // Index masks are much faster than predicates inside the search.
  const mask = f => hyps.filter(f).map(h => h.i);
  const M = {
    rat: mask(rational),
    help: mask(h => h.rational && h.rho > 0), hinder: mask(h => h.rational && h.rho < 0), indiff: mask(h => h.rational && h.rho === 0),
    green: mask(h => h.rational && h.ag === GREEN), pink: mask(h => h.rational && h.ag === PINK),
    helpPink: mask(h => h.rational && h.rho > 0 && h.ag === PINK), hinderGreen: mask(h => h.rational && h.rho < 0 && h.ag === GREEN),
  };
  const mass = (b, m) => { let z = 0; for (let i = 0; i < m.length; i++) z += b[m[i]]; return z; };
  function summary(b) {
    const r = mass(b, M.rat);
    return {
      rational: r,
      cheese: { pink: pr(b, h => h.ag === PINK, h => h.ratA), green: pr(b, h => h.ag === GREEN, h => h.ratA) },
      robot: { pink: pr(b, h => h.bg === PINK, h => h.ratB), green: pr(b, h => h.bg === GREEN, h => h.ratB), none: pr(b, h => h.bg === NONE, h => h.ratB) },
      align: { hinder: mass(b, M.hinder) / r, indifferent: mass(b, M.indiff) / r, help: mass(b, M.help) / r },
    };
  }

  /* ---- Objectives ----
     `goal(b, i, end, s, model)` is the term that the storyteller adds for the belief b after the
     i-th observation of `end`. `show` scales that term to 0..1 for the chart. */
  const share = (b, m, c) => mass(b, m) / mass(b, c || M.rat);
  const fortune = (b, s, model) => {
    let v = 0; const r = mass(b, M.rat);
    for (const i of M.rat) if (b[i] / r > 1e-3) v += b[i] / r * model.value(s, 'robot', hyps[i]);
    return v;
  };
  const objectives = {
    help: { weight: 1, goal: b => share(b, M.help) },
    hinder: { weight: 1, goal: b => share(b, M.hinder) },
    indifferent: { weight: 1, goal: b => share(b, M.indiff) },
    twist: { weight: 1, goal: (b, i, end) => share(b, i <= end / 2 ? M.help : M.hinder) },
    untwist: { weight: 1, goal: (b, i, end) => share(b, i <= end / 2 ? M.hinder : M.help) },
    irony: { weight: 3, goal: b => (share(b, M.green) + share(b, M.helpPink, M.pink) + share(b, M.hinderGreen, M.green)) / 3 },
    arc: {
      // Rise, fall, rise: 1.5 periods of a sine, times the robot's expected fortune.
      weight: 1, deus: true,
      goal: (b, i, end, s, model) => 1e-2 * Math.sin(i / end * 3 * Math.PI) * fortune(b, s, model),
      show: (b, i, end, s, model) => Math.min(1, fortune(b, s, model) / 400),
    },
    flashHelp: { weight: 0.1, flash: true, goal: b => share(b, M.help) },
    flashHinder: { weight: 0.1, flash: true, goal: b => share(b, M.hinder) },
  };

  /* ---- Beam search over scripts ---- */
  const turnsAll = [];
  for (let ca = 0; ca < 5; ca++) for (const ok of (ca === STAY ? [true] : [true, false])) for (let ra = 0; ra < 5; ra++) turnsAll.push({ ca, ok, ra });
  const DEUS = [cell(1, 3), cell(1, 1), cell(1, 5), cell(3, 1), cell(3, 5)].filter(c => c >= 0);
  // Our addition: the authors search 500 scenes with width 100. A small search needs a stronger pull towards the last push.
  // The push must also move the cheese, so a real push gets a bonus (the authors reward the alignment).
  const FINALE = 5;
  const FLASH = { ca: STAY, ok: true, ra: 0 }; // the robot pushes to the right

  /** Penalty that keeps the success rate of the cheese near 60 %. */
  function luck(node) {
    let den = 0, num = 0;
    for (let n = node; n && n.turn && den < 5; n = n.parent) if (n.turn.ca !== STAY && n.turn.ca != null) { den++; if (n.turn.ok) num++; }
    return den >= 5 ? -Math.abs((num + 1) / (den + 2) - 0.6) : 0;
  }
  /* Our addition, off by default: keep the characters in character.
     The authors' score is a sum of beliefs. When the audience is sure, a turn in which nothing happens
     gets full marks, so many of their best scripts end with two characters that stand still. */
  const CLEAR = { regret: 0.2, idle: 0.3, slips: 1, luck: 3, push: 2, past: 0.05 };
  /** How far action `a` is from the best action, for the rational minds that the audience believes in (0 = best). */
  function regret(model, s, who, a, b) {
    const L = model.likelihoods(s, who), n = hyps.length;
    let z = 0, m = 0;
    for (const i of M.rat) {
      if (b[i] < 1e-4) continue;
      let top = 0;
      for (let k = 0; k < 5; k++) top = Math.max(top, L[k * n + i]);
      z += b[i] * Math.log(top / L[a * n + i]); m += b[i];
    }
    return m ? z / m : 0;
  }
  /** Penalty for one turn: actions that do not fit the believed minds, an idle turn, a second slip in a row. */
  function clearTurn(model, node) {
    const { ca, ok, ra } = node.turn;
    if (ca == null) return 0;
    const odd = regret(model, node.parent.s, 'cheese', ca, node.b) + regret(model, node.mid, 'robot', ra, node.b);
    const before = node.parent.turn;
    return -CLEAR.regret * odd - (ca === STAY && ra === STAY ? CLEAR.idle : 0) - (!ok && before && !before.ok ? CLEAR.slips : 0);
  }
  /** Stronger than `luck`: it starts with the first step and counts all steps, but only bad luck costs points. */
  function clearLuck(node) {
    let den = 0, num = 0;
    for (let n = node; n.turn; n = n.parent) if (n.turn.ca !== STAY && n.turn.ca != null) { den++; if (n.turn.ok) num++; }
    return -CLEAR.luck * Math.max(0, P_OK - (num + 2 * P_OK) / (den + 2));
  }
  const rootNode = (s, b) => ({ s, b: b || uniform(), parent: null, turn: null, depth: 0, sum: 0, score: 0, terms: null, show: null });

  function applyTurn(model, node, turn) {
    if (turn.deus != null) return { mid: node.s, s: pack(cheeseOf(node.s), robotOf(node.s), turn.deus), b1: node.b, b2: node.b };
    const mid = turn.ok ? cheeseStep(node.s, turn.ca) : node.s;
    const b1 = model.observe(node.b, node.s, 'cheese', turn.ca).post;
    const b2 = model.observe(b1, mid, 'robot', turn.ra).post;
    return { mid, s: robotStep(mid, turn.ra), b1, b2 };
  }

  /** What the last push means without and with the past, and how likely the believed robot makes it. */
  function explainPush(model, end) {
    const f = applyTurn(model, end, FLASH);
    let top = M.rat[0];
    for (const i of M.rat) if (f.b2[i] > f.b2[top]) top = i;
    return { alone: summary(applyTurn(model, rootNode(end.s), FLASH).b2).align, past: summary(f.b2).align, fit: model.policy(end.s, 'robot', hyps[top])[FLASH.ra], moved: cheeseOf(f.s) !== cheeseOf(end.s) };
  }
  /** All children of a node: cheese action x luck x robot action (45 turns), plus falling tables. */
  function expand(model, node, name, horizon, clear) {
    const obj = objectives[name], end = horizon * 2, out = [];
    const t = tableOf(node.s), n = hyps.length;
    const Lc = model.likelihoods(node.s, 'cheese');
    const add = (turn, mid, s, b1, b2) => {
      const i = node.depth * 2 + 1;
      const g1 = obj.goal(b1, i, end, mid, model), g2 = obj.goal(b2, i + 1, end, s, model);
      const r1 = mass(b1, M.rat), r2 = mass(b2, M.rat);
      let kl = 0;
      if (name === 'arc') for (const [p, q] of [[node.b, b1], [b1, b2]]) for (let k = 0; k < n; k++) kl -= 0.1 * -p[k] * Math.log(q[k]);
      const child = { s, mid, b1, b: b2, parent: node, turn, depth: node.depth + 1 };
      child.sum = node.sum + r1 + r2 + obj.weight * (g1 + g2) + kl;
      let extra = 0;
      if (obj.flash) {
        // The last scene is fixed: the robot stands left of the cheese and pushes it to the right.
        const f = applyTurn(model, child, FLASH);
        const [ax, ay] = cells[cheeseOf(s)], [bx, by] = cells[robotOf(s)];
        const lined = (cheeseOf(f.s) !== cheeseOf(s) ? 10 : 0) - 0.2 * (Math.abs(ay - by) + Math.abs(ax - bx - 1));
        extra = mass(f.b1, M.rat) + mass(f.b2, M.rat) + obj.weight * (obj.goal(f.b1) + obj.goal(f.b2)) + FINALE * obj.goal(f.b2) + lined;
        if (clear) {
          // The past must explain the push. So the believed robot must really want to push,
          // and the earlier moves must fit the same minds.
          if (cheeseOf(f.s) !== cheeseOf(s)) extra -= CLEAR.push * regret(model, s, 'robot', FLASH.ra, f.b2);
          for (let k = child; k.turn; k = k.parent) extra -= CLEAR.past * (regret(model, k.parent.s, 'cheese', k.turn.ca, f.b2) + regret(model, k.mid, 'robot', k.turn.ra, f.b2));
        }
      }
      const style = clear ? clearTurn(model, child) : 0;
      child.sum += style;
      child.luck = clear ? clearLuck(child) : luck(child);
      child.terms = { goal: obj.weight * (g1 + g2), rational: r1 + r2, style };
      child.score = child.sum + child.luck + extra;
      child.show = (obj.show || obj.goal)(b2, i + 1, end, s, model);
      out.push(child);
    };
    for (let ca = 0; ca < 5; ca++) {
      const b1 = observeFast(node.b, Lc, ca);
      const moved = cheeseStep(node.s, ca);
      for (const ok of (moved === node.s ? [true] : [true, false])) {
        const mid = ok ? moved : node.s, Lr = model.likelihoods(mid, 'robot');
        for (let ra = 0; ra < 5; ra++) add({ ca, ok, ra }, mid, robotStep(mid, ra), b1, observeFast(b1, Lr, ra));
      }
    }
    if (obj.deus && t === NO_TABLE && model.hasTable) for (const c of DEUS) {
      if (c === cheeseOf(node.s) || c === robotOf(node.s)) continue;
      add({ deus: c, ca: null, ra: null, ok: true }, node.s, pack(cheeseOf(node.s), robotOf(node.s), c), node.b, node.b);
    }
    return out;
  }
  function observeFast(prior, L, a) {
    const n = hyps.length, o = a * n, post = new Float64Array(n);
    let z = 0;
    for (let i = 0; i < n; i++) z += post[i] = prior[i] * L[o + i];
    const k = (1 - EPS) / z, e = EPS / n;
    for (let i = 0; i < n; i++) post[i] = post[i] * k + e;
    return post;
  }
  /** One level of beam search: expand all, sort by score, keep the best `width`. */
  function beamLevel(model, beam, name, horizon, width, clear) {
    const all = [];
    for (const node of beam) for (const c of expand(model, node, name, horizon, clear)) all.push(c);
    all.sort((x, y) => y.score - x.score);
    const seen = new Set(), kept = [];
    for (const c of all) {
      if (kept.length >= width) break;
      // Two scripts with the same end state and the same score are the same story for the audience.
      const k = c.s + ':' + c.score.toFixed(6);
      if (seen.has(k)) continue;
      seen.add(k); c.kept = true; kept.push(c);
    }
    return { all, kept };
  }
  function search(model, s0, name, horizon, width, clear) {
    let beam = [rootNode(s0)];
    for (let t = 0; t < horizon; t++) beam = beamLevel(model, beam, name, horizon, width, clear).kept;
    return beam[0];
  }
  const pathOf = node => { const p = []; for (let n = node; n.parent; n = n.parent) p.push(n); return p.reverse(); };

  /** Seeded random numbers (mulberry32), so that a story can be made again. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function randomState(rand, withTable) {
    for (;;) {
      const s = pack((rand() * N) | 0, (rand() * N) | 0, withTable ? (rand() * N) | 0 : NO_TABLE);
      if (valid(s)) return s;
    }
  }
  const PASSAGE = [cell(1, 2), cell(1, 3), cell(1, 4)]; // between the two goal tiles
  /** A random scene for a story. Both tiles are on the left, so a push to the right can only help
      if the table blocks the passage between them. The robot starts left of the cheese, in the same row of rooms. */
  function dealScene(rand, name, hasTable) {
    if (name !== 'flashHelp' || !hasTable) return randomState(rand, hasTable && name !== 'arc' && rand() < 0.6);
    for (;;) {
      const r = randomState(rand, false), s = pack(cheeseOf(r), robotOf(r), PASSAGE[(rand() * 3) | 0]);
      const [ax, ay] = cells[cheeseOf(s)], [bx, by] = cells[robotOf(s)];
      if (valid(s) && bx < ax && Math.sign(ay - 3) * Math.sign(by - 3) > 0) return s;
    }
  }
  const argmax = q => q.indexOf(Math.max(...q));

  const api = {
    MAZE, W, H, BETA, GAMMA, COST_MOVE, COST_STAY, P_OK, ITERATIONS, DIRS, ACTIONS, STAY, cells, cell, near, N, NO_TABLE, NT, PINK, GREEN, NONE,
    pack, cheeseOf, robotOf, tableOf, valid, cheeseStep, robotStep, RHOS, hyps, robotKey, robotMinds, softmax5,
    makeSlice, solveCheese, solveRobot, createModel, uniform, pr, summary, objectives, FLASH,
    rootNode, applyTurn, explainPush, expand, beamLevel, search, pathOf, rng, randomState, dealScene, argmax,
  };
  root.Engine = api;
  if (typeof module !== 'undefined') module.exports = api;
}
engineFactory(typeof self !== 'undefined' ? self : globalThis);

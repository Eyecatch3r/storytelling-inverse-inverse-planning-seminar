/* The hill model of Chandra et al. (2023), ported from lampworld/model.py and Mime.ipynb:
   a mass-spring hopper with trained controllers pulls a box up a hill.
   The simulator is differentiable: every step has a hand-written adjoint (reverse pass).
   Plain script: it runs in the page, in a Web Worker and in Node (test.js). */
(function (root) {
  'use strict';
  const SUBSTEPS = 4, DT = 0.1 / 8, G = 1.2, MASS = 10, K = 500, DAMP = 20, KG = 2000, STRETCH = 0.25, THETA = 0.1;
  const LIGHT = 0.1, HEAVY = 0.5; // box mass factors from the paper
  const NODES = 19, NX = NODES * 2, NOBS = 77, NACT = 6;
  const tan = Math.tan(THETA), cos = Math.cos(THETA), sin = Math.sin(THETA);

  const X0 = [
    [-.8, -.8], [.8, -.8], [0, 0], [-.4, .5], [.4, .5], [0, 1], [-.4, 1.5], [.4, 1.5], [0, 2], [-.4, 2.5], [.4, 2.5],
    [-3, -1], [-3, 0], [-4, -1], [-4, 0], [-5, -1], [-5, 0], [-6, -1], [-6, 0],
  ].flatMap(([x, y]) => [(x - 4) * 5, (y + 0.4) * 4]);
  const SPRINGS = [
    [0, 1], [1, 2], [0, 2], [2, 3], [2, 4], [3, 4], [3, 5], [4, 5], [5, 6], [5, 7], [6, 7], [6, 8], [7, 8], [8, 9], [8, 10], [9, 10],
    [0, 3], [3, 6], [6, 9], [1, 4], [4, 7], [7, 10], // 16..21: the six muscles
    [11, 12], [11, 13], [11, 14], [12, 13], [12, 14], [13, 14], [13, 15], [13, 16], [14, 15], [14, 16], [15, 16], [15, 17], [15, 18],
    [16, 17], [16, 18], [17, 18], [6, 12], // last: the rope
  ];
  const NS = SPRINGS.length, SI = SPRINGS.map(s => s[0]), SJ = SPRINGS.map(s => s[1]);
  const L0 = SPRINGS.map(([i, j]) => Math.hypot(X0[2 * i] - X0[2 * j], X0[2 * i + 1] - X0[2 * j + 1]));
  const KS = SPRINGS.map((_, e) => e === NS - 1 ? K * 0.2 : K);
  const MU = Array.from({ length: NODES }, (_, i) => i >= 11 ? 5 : 0.3);
  const masses = f => Float64Array.from({ length: NODES }, (_, i) => i < 2 ? MASS * 5 : i >= 11 ? MASS * f : MASS);
  const M_LIGHT = masses(LIGHT), M_HEAVY = masses(HEAVY);

  const start = () => ({ x: Float64Array.from(X0), v: new Float64Array(NX) });

  /* ---- Simulator ---- */
  function substep(x, v, m, len, x1, v1) {
    const F = new Float64Array(NX);
    for (let e = 0; e < NS; e++) {
      const i = 2 * SI[e], j = 2 * SJ[e];
      const dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], L = Math.sqrt(dx * dx + dy * dy), ux = dx / L, uy = dy / L;
      const c = L - len[e], mag = KS[e] * (c > 1 ? 1 : c < -1 ? -1 : c) + DAMP * ((v[i] - v[j]) * ux + (v[i + 1] - v[j + 1]) * uy);
      F[i] -= mag * ux; F[i + 1] -= mag * uy; F[j] += mag * ux; F[j + 1] += mag * uy;
    }
    for (let n = 0; n < NODES; n++) {
      const i = 2 * n, depth = tan * x[i] - x[i + 1];
      if (depth > 0) {
        const f = depth * cos * KG, slip = -Math.sign(v[i] * cos + v[i + 1] * sin) * f * MU[n];
        F[i] += -f * sin + slip * cos; F[i + 1] += f * cos + slip * sin;
      }
      v1[i] = v[i] + F[i] / m[n] * DT;
      v1[i + 1] = v[i + 1] + (F[i + 1] / m[n] - G) * DT;
      x1[i] = x[i] + v1[i] * DT; x1[i + 1] = x[i + 1] + v1[i + 1] * DT;
    }
  }
  function lengths(a) {
    const len = Float64Array.from(L0);
    for (let k = 0; k < NACT; k++) len[16 + k] *= 1 + STRETCH * Math.tanh(a[k]);
    return len;
  }
  /** One control step. Keeps the substeps in a tape for the reverse pass. */
  function step(s, a, m) {
    const len = lengths(a), tape = [s];
    for (let k = 0; k < SUBSTEPS; k++) {
      const n = { x: new Float64Array(NX), v: new Float64Array(NX) };
      substep(tape[k].x, tape[k].v, m, len, n.x, n.v);
      tape.push(n);
    }
    return { x: tape[SUBSTEPS].x, v: tape[SUBSTEPS].v, tape, len };
  }
  /** Reverse pass of `step`: gradient at the output -> gradients at x, v and the action. */
  function stepBack(out, a, m, gx, gv, ga) {
    const gl = new Float64Array(NACT);
    for (let k = SUBSTEPS - 1; k >= 0; k--) {
      const { x, v } = out.tape[k], gF = new Float64Array(NX);
      for (let i = 0; i < NX; i++) { gv[i] += DT * gx[i]; gF[i] = gv[i] * DT / m[i >> 1]; }
      for (let e = 0; e < NS; e++) {
        const i = 2 * SI[e], j = 2 * SJ[e];
        const dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], L = Math.sqrt(dx * dx + dy * dy), ux = dx / L, uy = dy / L;
        const wx = v[i] - v[j], wy = v[i + 1] - v[j + 1], c = L - out.len[e], inside = c < 1 && c > -1;
        const mag = KS[e] * (c > 1 ? 1 : c < -1 ? -1 : c) + DAMP * (wx * ux + wy * uy);
        const fx = gF[j] - gF[i], fy = gF[j + 1] - gF[i + 1], gm = fx * ux + fy * uy;
        const hx = mag * fx + DAMP * gm * wx, hy = mag * fy + DAMP * gm * wy, h = hx * ux + hy * uy, gL = inside ? KS[e] * gm : 0;
        const dxg = (hx - h * ux) / L + gL * ux, dyg = (hy - h * uy) / L + gL * uy;
        gx[i] += dxg; gx[i + 1] += dyg; gx[j] -= dxg; gx[j + 1] -= dyg;
        const d = DAMP * gm;
        gv[i] += d * ux; gv[i + 1] += d * uy; gv[j] -= d * ux; gv[j + 1] -= d * uy;
        if (inside && e >= 16 && e < 22) gl[e - 16] -= KS[e] * gm;
      }
      for (let n = 0; n < NODES; n++) {
        const i = 2 * n;
        if (tan * x[i] - x[i + 1] > 0) {
          const f = -Math.sign(v[i] * cos + v[i + 1] * sin) * MU[n];
          const g = (gF[i] * (-sin + f * cos) + gF[i + 1] * (cos + f * sin)) * cos * KG;
          gx[i] += tan * g; gx[i + 1] -= g;
        }
      }
    }
    for (let k = 0; k < NACT; k++) { const t = Math.tanh(a[k]); ga[k] += gl[k] * L0[16 + k] * STRETCH * (1 - t * t); }
  }

  /* ---- What a viewer sees: positions relative to the hopper, and velocities ---- */
  function observe(s) {
    const o = new Float64Array(NOBS), x0 = s.x[0];
    for (let n = 0; n < NODES; n++) { o[1 + n] = s.x[2 * n] - x0; o[20 + n] = s.x[2 * n + 1] - tan * x0; }
    o.set(s.v, 39);
    return o;
  }
  function observeBack(go, gx, gv) {
    for (let n = 0; n < NODES; n++) {
      gx[2 * n] += go[1 + n]; gx[0] -= go[1 + n];
      gx[2 * n + 1] += go[20 + n]; gx[0] -= tan * go[20 + n];
    }
    for (let i = 0; i < NX; i++) gv[i] += go[39 + i];
  }

  /* ---- Networks (dense, ELU, dense, ELU, dense) ---- */
  function decode(layers) {
    const f32 = b64 => { const b = atob(b64), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return Float64Array.from(new Float32Array(u.buffer)); };
    return layers.map(l => ({ w: f32(l.kernel), b: f32(l.bias), n: l.shape[0], m: l.shape[1] }));
  }
  function forward(net, input, outputs) {
    const acts = [input];
    net.forEach((l, d) => {
      const m = d === 2 ? outputs : l.m, x = acts[d], y = new Float64Array(m);
      for (let j = 0; j < m; j++) y[j] = l.b[j];
      for (let i = 0; i < l.n; i++) { const xi = x[i]; if (xi) for (let j = 0, o = i * l.m; j < m; j++) y[j] += xi * l.w[o + j]; }
      if (d < 2) for (let j = 0; j < m; j++) if (y[j] < 0) y[j] = Math.exp(y[j]) - 1;
      acts.push(y);
    });
    return acts;
  }
  function backward(net, acts, g) {
    for (let d = 2; d >= 0; d--) {
      const l = net[d], m = g.length, h = new Float64Array(l.n), x = acts[d];
      for (let i = 0; i < l.n; i++) {
        let z = 0;
        for (let j = 0, o = i * l.m; j < m; j++) z += l.w[o + j] * g[j];
        h[i] = d > 0 && x[i] < 0 ? z * (x[i] + 1) : z; // derivative of ELU
      }
      g = h;
    }
    return g;
  }

  function createHill(data) {
    const pi = { light: decode(data.piLight), heavy: decode(data.piHeavy) }, V = decode(data.vLight);
    const act = (net, s) => forward(net, observe(s), NACT)[3];

    /** The viewer simulates both ideas for one step and compares each with what happened. */
    function compare(s, next) {
      const seen = observe(next);
      const err = (net, m) => {
        const p = step(s, act(net, s), m), o = observe(p);
        let z = 0;
        for (let i = 0; i < NOBS; i++) z += (o[i] - seen[i]) ** 2;
        return { err: z / NOBS, pred: p };
      };
      return { light: err(pi.light, M_LIGHT), heavy: err(pi.heavy, M_HEAVY) };
    }

    /** Plays one trajectory. `schedule` (Float64Array, 6 per step) is added to the controller output. */
    function roll(s, { controller = 'light', box = LIGHT, schedule = null, steps = 1 }) {
      const m = masses(box), out = [];
      for (let t = 0; t < steps; t++) {
        const a = Float64Array.from(act(pi[controller], s));
        if (schedule) for (let k = 0; k < NACT; k++) a[k] += schedule[t * NACT + k] || 0;
        const n = step(s, a, m), c = compare(s, n);
        out.push({ x: n.x, v: n.v, errLight: c.light.err, errHeavy: c.heavy.err });
        s = { x: n.x, v: n.v };
      }
      return out;
    }

    /** Cost of a schedule and its gradient. Low cost = the heavy story explains the motion better.
        Same terms as the authors' `cost`: calm motion, heavy minus light error, stay upright. */
    function cost(s0, schedule, steps, weight = 20) {
      const T = [], grad = new Float64Array(schedule.length);
      let s = s0, total = 0;
      for (let t = 0; t < steps; t++) {
        const o = observe(s), pa = forward(pi.light, o, NACT), va = forward(V, o, 1);
        const a = Float64Array.from(pa[3], (z, k) => z + schedule[t * NACT + k]);
        const n = step(s, a, M_LIGHT), seen = observe(n);
        const aH = forward(pi.heavy, o, NACT);
        const pL = step(s, pa[3], M_LIGHT), pH = step(s, aH[3], M_HEAVY), oL = observe(pL), oH = observe(pH);
        let eL = 0, eH = 0, sp = 0;
        for (let i = 0; i < NOBS; i++) { eL += (oL[i] - seen[i]) ** 2; eH += (oH[i] - seen[i]) ** 2; }
        for (let i = 0; i < NX; i++) sp += n.v[i] ** 2;
        total += 0.5 * sp / NX + weight * (eH - eL) / NOBS + 10 * Math.max(0, 1700 - va[3][0]) / 1000;
        T.push({ s, pa, va, a, n, seen, aH, pL, pH, oL, oH });
        s = { x: n.x, v: n.v };
      }
      let gx = new Float64Array(NX), gv = new Float64Array(NX);
      for (let t = steps - 1; t >= 0; t--) {
        const { pa, va, a, n, seen, aH, pL, pH, oL, oH } = T[t];
        const gs = new Float64Array(NOBS), gL = new Float64Array(NOBS), gH = new Float64Array(NOBS), c = 2 * weight / NOBS;
        for (let i = 0; i < NOBS; i++) { gL[i] = -c * (oL[i] - seen[i]); gH[i] = c * (oH[i] - seen[i]); gs[i] = -gL[i] - gH[i]; }
        observeBack(gs, gx, gv);
        for (let i = 0; i < NX; i++) gv[i] += n.v[i] / NX;
        const ga = new Float64Array(NACT), gaH = new Float64Array(NACT);
        stepBack(n, a, M_LIGHT, gx, gv, ga);
        for (let k = 0; k < NACT; k++) grad[t * NACT + k] = ga[k] / steps;
        for (const [p, act_, m, go, g] of [[pL, pa[3], M_LIGHT, gL, ga], [pH, aH[3], M_HEAVY, gH, gaH]]) {
          const px = new Float64Array(NX), pv = new Float64Array(NX);
          observeBack(go, px, pv);
          stepBack(p, act_, m, px, pv, g);
          for (let i = 0; i < NX; i++) { gx[i] += px[i]; gv[i] += pv[i]; }
        }
        const go = backward(pi.light, pa, ga), goH = backward(pi.heavy, aH, gaH);
        for (let i = 0; i < NOBS; i++) go[i] += goH[i];
        if (va[3][0] < 1700) { const g = backward(V, va, Float64Array.of(-0.01)); for (let i = 0; i < NOBS; i++) go[i] += g[i]; }
        observeBack(go, gx, gv);
      }
      return { cost: total / steps, grad, end: s };
    }

    /** Gradient descent (Adam) on one chunk of the performance. Call `iterate` until it is good enough. */
    function rehearsal(s0, steps, rand, { iterations = 300, rate = 0.03, weight = 20 } = {}) {
      const n = steps * NACT, x = new Float64Array(n), m1 = new Float64Array(n), m2 = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = (rand() - 0.5) * 0.02;
      let it = 0;
      const best = { cost: Infinity, schedule: x.slice() };
      return {
        best,
        iterate() {
          const c = cost(s0, x, steps, weight), lr = rate * (0.05 + 0.95 * (1 + Math.cos(Math.PI * Math.min(1, it / iterations))) / 2);
          it++;
          if (c.cost < best.cost) { best.cost = c.cost; best.schedule = x.slice(); }
          let norm = 0;
          for (const g of c.grad) norm += g * g;
          const clip = Math.min(1, 1 / Math.sqrt(norm));
          for (let i = 0; i < n; i++) {
            const g = c.grad[i] * clip;
            m1[i] = 0.9 * m1[i] + 0.1 * g; m2[i] = 0.99 * m2[i] + 0.01 * g * g;
            x[i] -= lr * (m1[i] / (1 - 0.9 ** it)) / (Math.sqrt(m2[i] / (1 - 0.99 ** it)) + 1e-8);
          }
          return c.cost;
        },
      };
    }
    return { roll, cost, rehearsal, compare, act, pi };
  }

  const api = { createHill, start, step, observe, masses, LIGHT, HEAVY, THETA, NACT, SPRINGS };
  root.Hill = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);

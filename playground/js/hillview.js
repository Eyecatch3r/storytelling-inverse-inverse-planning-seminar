/* Hill lab: honest hoppers, a mime, and a viewer that guesses the weight of the box. */
'use strict';
App.buildHill = root => {
  if (!self.HILL_DATA || !self.TRACK_DATA) {
    root.append(h('p.missing', null, 'The hill needs js/hill-data.js. Run “python tools/get-hill-data.py” in the playground folder, then load this page again.'));
    return { enter() {}, leave() {} };
  }
  const H = Hill, hill = H.createHill(self.HILL_DATA), tanT = Math.tan(H.THETA);
  const IDEA = { light: '#3b8fd4', heavy: '#1d2b44' };
  const N = self.TRACK_DATA.mime.x.length;
  const TRACKS = [
    { id: 'light', name: 'Honest, light box', color: '#14907f', box: H.LIGHT, ...self.TRACK_DATA.light },
    { id: 'heavy', name: 'Honest, heavy box', color: '#b5790a', box: H.HEAVY, ...self.TRACK_DATA.heavy },
    { id: 'mime', name: 'Mime, light box', color: '#7a3bb8', box: H.LIGHT, ...self.TRACK_DATA.mime },
  ];
  let mode = 'compare', t = 0, playing = false, speed = 1, sel = 2, eye = 0.4, active = false, last = 0, showTrue = true;
  let quiz = null, reh = null;
  const el = {};

  /** Viewer: log-odds(heavy) += eye * (error of the light story - error of the heavy story). Limited, so that a belief can change again. */
  function believe(tr) { let l = 0; tr.p = tr.e.map(([a, b]) => { l = Math.max(-5, Math.min(5, l + eye * (a - b))); return 1 / (1 + Math.exp(-l)); }); }
  TRACKS.forEach(believe);

  root.append(
    h('div.left', null,
      h('div.who', null, h('h2', null, 'Who pulls the heavier box?'),
        segmented('Hill mode', [['compare', 'Compare'], ['rehearse', 'Rehearse live'], ['quiz', 'Test yourself']], mode, setMode),
        el.intro = h('p.who-text')),
      el.stage = h('div.hill', null, el.canvas = h('canvas', { role: 'img', 'aria-label': 'Hoppers that pull boxes up a hill' })),
      el.transport = h('div.transport', null,
        el.play = h('button.primary.round', { type: 'button', 'aria-label': 'Play or pause', onclick: () => { if (t >= N - 1) t = 0; playing = !playing; button(); } }),
        el.seek = h('input', { type: 'range', min: 0, max: N - 1, value: 0, 'aria-label': 'Time', oninput: e => { playing = false; button(); t = +e.target.value; draw(); } }),
        segmented('Speed', [[0.25, 'Slow'], [1, 'Normal'], [3, 'Fast']], 1, v => { speed = v; })),
      el.chartBox = h('figure.hill-chart', null, el.chartCap = h('figcaption'), el.chart = h('canvas', { role: 'img', 'aria-label': 'Belief that the box is heavy, over time' }))),
    el.right = h('div.right.sheet'));
  const button = () => el.play.replaceChildren(icon(playing ? ICONS.pause : ICONS.play));

  /* ---- Drawing ---- */
  const HOPPER = [0, 1, 2, 4, 5, 7, 8, 10, 9, 8, 6, 5, 3, 2, 0], BOX = [11, 12, 18, 17];
  const VIEW = { x0: -62, x1: 52 };
  function track(g, w, base, x, { color, ground = true, dashed = false, scale }) {
    const k = scale || w / (VIEW.x1 - VIEW.x0), X = i => (x[2 * i] - VIEW.x0) * k, Y = i => base - x[2 * i + 1] * k;
    const path = (list, close) => { g.beginPath(); list.forEach((n, i) => g[i ? 'lineTo' : 'moveTo'](X(n), Y(n))); if (close) g.closePath(); };
    if (ground) {
      g.fillStyle = '#4f7a5c'; g.beginPath(); g.moveTo(0, base - tanT * VIEW.x0 * k); g.lineTo(w, base - tanT * VIEW.x1 * k); g.lineTo(w, base + 400); g.lineTo(0, base + 400); g.fill();
      g.strokeStyle = '#335641'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, base - tanT * VIEW.x0 * k); g.lineTo(w, base - tanT * VIEW.x1 * k); g.stroke();
    }
    g.lineJoin = 'round';
    if (dashed) { g.setLineDash([5, 4]); g.strokeStyle = '#17231f'; g.lineWidth = 1.6; path([6, 12]); g.stroke(); path(BOX, true); g.stroke(); path(HOPPER, true); g.stroke(); g.setLineDash([]); return; }
    g.strokeStyle = '#5a615e'; g.lineWidth = 2; path([6, 12]); g.stroke();
    g.fillStyle = color; path(BOX, true); g.fill(); g.strokeStyle = '#17231f'; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = '#c93464'; path(HOPPER, true); g.fill(); g.stroke();
    return { X, Y, k };
  }
  function meter(g, x, y, p, label, w = 116) {
    g.fillStyle = 'rgba(255,255,255,.94)'; g.beginPath(); g.roundRect(x, y, w + 16, 40, 8); g.fill();
    g.fillStyle = '#17231f'; g.font = '600 12.5px Bricolage, sans-serif'; g.textAlign = 'left'; g.fillText(label, x + 8, y + 16);
    g.fillStyle = IDEA.light; g.beginPath(); g.roundRect(x + 8, y + 24, w, 8, 4); g.fill();
    if (p > 0.03) { g.fillStyle = IDEA.heavy; g.beginPath(); g.roundRect(x + 8, y + 24, w * p, 8, 4); g.fill(); }
  }
  const says = p => p > 0.5 ? `looks heavy, ${pct(p)}` : `looks light, ${pct(1 - p)}`;
  let rows = [];
  function draw() {
    if (!active) return;
    const { g, w, h: hh } = fitCanvas(el.canvas), i = Math.round(t);
    const sky = g.createLinearGradient(0, 0, 0, hh); sky.addColorStop(0, '#bcd3e6'); sky.addColorStop(1, '#e4edf0');
    g.fillStyle = sky; g.fillRect(0, 0, w, hh);
    if (mode === 'rehearse') { drawRehearsal(g, w, hh); return; }
    const list = mode === 'quiz' ? quiz.pair : TRACKS, k = Math.min(w / (VIEW.x1 - VIEW.x0), hh / (list.length * 19 + 14)), gap = (hh - 14 * k) / list.length;
    rows = [];
    list.forEach((tr, r) => {
      const base = gap * (r + 1) + 1.5 * k, fr = tr.x[Math.min(i, N - 1)];
      const s = track(g, w, base, fr, { color: mode === 'quiz' ? ['#d8a01d', '#4a7fb0'][r] : tr.color });
      const left = Math.max(6, Math.min(w - 140, s.X(18) - 50)), top = Math.min(s.Y(18), s.Y(12)) - 50;
      rows.push([base - gap, base]);
      if (mode === 'compare') {
        // On a small screen the short meter stays behind the hopper.
        if (w < 560) meter(g, Math.max(6, Math.min(s.X(11), s.X(17))), top, tr.p[i], says(tr.p[i]).replace('looks ', ''), 74); else meter(g, left, top, tr.p[i], says(tr.p[i]));
        g.font = (r === sel ? '700' : '500') + ' 14px Bricolage, sans-serif'; g.textAlign = 'right'; g.fillStyle = '#fff';
        g.fillText(tr.name + (r === sel && w >= 560 ? '  (selected)' : ''), w - 14, base - tanT * VIEW.x1 * s.k + 36);
      } else { g.font = '700 16px Bricolage, sans-serif'; g.textAlign = 'right'; g.fillStyle = '#fff'; g.fillText('Box ' + 'AB'[r], w - 14, base - tanT * VIEW.x1 * s.k + 36); }
    });
    el.seek.value = i;
    if (mode === 'compare') { drawChart(); drawLens(); }
  }
  el.canvas.onclick = e => { if (mode !== 'compare') return; const y = e.offsetY, r = rows.findIndex(([a, b]) => y >= a + 12 && y < b + 12); if (r >= 0) { sel = r; panel(); draw(); } };

  function drawChart() {
    const { g, w, h: hh } = fitCanvas(el.chart), L = 34, R = 8, T = 8, B = 8, X = i => L + i / (N - 1) * (w - L - R), Y = p => T + (1 - p) * (hh - T - B);
    g.font = '12px Bricolage, sans-serif'; g.textAlign = 'right'; g.lineWidth = 1;
    for (const p of [0, 0.5, 1]) { g.strokeStyle = COLORS.line; g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.fillStyle = COLORS.muted; g.fillText(p === 0.5 ? '½' : p, L - 8, Y(p) + 4); }
    const i = Math.round(t);
    TRACKS.forEach((tr, r) => { g.strokeStyle = tr.color; g.globalAlpha = r === sel ? 1 : 0.55; g.lineWidth = r === sel ? 2.6 : 1.8; g.beginPath(); for (let q = 0; q < N; q += 3) g.lineTo(X(q), Y(tr.p[q])); g.stroke(); });
    g.globalAlpha = 1; g.strokeStyle = COLORS.ink; g.lineWidth = 1; g.beginPath(); g.moveTo(X(i), T); g.lineTo(X(i), hh - B); g.stroke();
    TRACKS.forEach(tr => { g.fillStyle = tr.color; g.beginPath(); g.arc(X(i), Y(tr.p[i]), 4.5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); });
  }
  el.chart.onpointerdown = el.chart.onpointermove = e => { if (e.type === 'pointermove' && !e.buttons) return; playing = false; button(); const r = el.chart.getBoundingClientRect(); t = Math.max(0, Math.min(N - 1, (e.clientX - r.left - 34) / (r.width - 42) * (N - 1))); draw(); };

  /* The viewer's two simulations, enlarged. */
  function drawLens() {
    if (!el.lens) return;
    const tr = TRACKS[sel], i = Math.max(1, Math.round(t)), prev = { x: Float64Array.from(tr.x[i - 1]), v: Float64Array.from(tr.v[i - 1]) }, now = { x: tr.x[i], v: tr.v[i] };
    const c = hill.compare(prev, now), { g, w, h: hh } = fitCanvas(el.lens), k = Math.min(w / 44, (hh - 24) / 23), ox = tr.x[i][0] + 12, oy = tanT * tr.x[i][0] - 1.5;
    const X = x => w - (ox - x) * k, Y = y => hh - 14 - (y - oy) * k;
    g.fillStyle = '#e4edf0'; g.fillRect(0, 0, w, hh);
    g.fillStyle = '#4f7a5c'; g.beginPath(); g.moveTo(0, Y(tanT * (ox - w / k))); g.lineTo(w, Y(tanT * ox)); g.lineTo(w, hh); g.lineTo(0, hh); g.fill();
    const path = l => { g.beginPath(); l.forEach((n, q) => g[q ? 'lineTo' : 'moveTo'](X(now.x[2 * n]), Y(now.x[2 * n + 1]))); g.closePath(); };
    g.globalAlpha = 0.45; g.fillStyle = '#c93464'; path(HOPPER); g.fill(); g.fillStyle = tr.color; path(BOX); g.fill(); g.globalAlpha = 1;
    for (const id of ['light', 'heavy']) {
      const p = c[id].pred; g.strokeStyle = g.fillStyle = IDEA[id]; g.lineWidth = 2;
      for (let n = 0; n < 19; n++) {
        const ax = X(now.x[2 * n]), ay = Y(now.x[2 * n + 1]), dx = (p.v[2 * n] - now.v[2 * n]) * 14, dy = -(p.v[2 * n + 1] - now.v[2 * n + 1]) * 14, len = Math.hypot(dx, dy), f = Math.min(1, 46 / (len || 1));
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + dx * f, ay + dy * f); g.stroke(); g.beginPath(); g.arc(ax + dx * f, ay + dy * f, 2.4, 0, 7); g.fill();
      }
    }
    const [a, b] = tr.e[i], m = 1.2, p0 = tr.p[i - 1], p1 = tr.p[i];
    el.eL.style.width = Math.min(100, a / m * 100) + '%'; el.eH.style.width = Math.min(100, b / m * 100) + '%';
    el.eLt.textContent = a.toFixed(3); el.eHt.textContent = b.toFixed(3);
    const odds = p => Math.log(p / (1 - p));
    el.math.replaceChildren(h('span', null, num(odds(p0)), h('small', null, 'log-odds before')), '+', h('span', null, eye.toFixed(2), h('small', null, 'eye')), '×', h('span', null, `(${a.toFixed(2)} − ${b.toFixed(2)})`, h('small', null, 'light − heavy')), '→', h('span.res', null, pct(p1), h('small', null, 'heavy')));
  }

  /* ---- Right panel ---- */
  function panel() {
    el.lens = null;
    if (mode === 'compare') {
      const tr = TRACKS[sel], bar = (id, label) => { const i = h('i', { style: `background:${IDEA[id]}` }), v = h('em'); el[id === 'light' ? 'eL' : 'eH'] = i; el[id === 'light' ? 'eLt' : 'eHt'] = v; return h('div.err', null, h('span', null, label), h('span.sbar', null, i), v); };
      const share = tr.e.filter(([a, b]) => b < a).length / N;
      el.right.replaceChildren(
        h('h2', null, 'Inside the viewer'),
        segmented('Track', TRACKS.map((x, i) => [i, [h('i.sw', { style: `background:${x.color}` }), ['Light', 'Heavy', 'Mime'][i]]]), sel, v => { sel = v; panel(); draw(); }),
        h('p', null, { light: 'The box is light and the hopper pulls it in the best way for a light box.', heavy: 'The box is five times heavier. The hopper needs a different gait and gets less far.', mime: 'The box is light. The hopper moves in the way that makes the viewer believe “heavy”.' }[tr.id]),
        h('p', null, 'For each moment, the viewer runs two simulations: “What if the box is light?” and “What if it is heavy?”. The lines show how far each prediction is from the real motion.'),
        el.lens = h('canvas.lens', { role: 'img', 'aria-label': 'Prediction errors of the two simulations' }),
        bar('light', 'Error if light'), bar('heavy', 'Error if heavy'),
        el.math = h('p.formula'),
        h('p.hint', null, `The smaller error wins. In this track, the heavy story fits better in ${Math.round(share * 100)} % of the moments.`),
        h('label.slider', null, h('span', null, 'Sharpness of the viewer’s eye', el.eyeOut = h('output', null, eye.toFixed(2))), h('input', { type: 'range', min: 0.02, max: 1.5, step: 0.02, value: eye, oninput: e => { eye = +e.target.value; el.eyeOut.textContent = eye.toFixed(2); TRACKS.forEach(believe); draw(); } })),
        h('p.hint', null, 'The sharpness is our dummy value. The physics, the controllers and the two errors come from the authors’ code.'));
      el.chartCap.replaceChildren(h('b', null, 'Belief that the box is heavy'), ...TRACKS.map(x => h('span.key', null, h('i', { style: `background:${x.color}` }), x.name)));
    } else if (mode === 'rehearse') {
      el.right.replaceChildren(
        h('h2', null, 'How the mime learns its act'),
        h('p', null, 'The storyteller changes the six muscles of the hopper a little, simulates 60 moments, and asks the viewer. Then it follows the gradient and tries again.'),
        h('p.math', null, 'cost = calm motion + 60 · (error if heavy − error if light) + stay upright'),
        h('div.row', null, el.go = h('button.primary', { type: 'button', onclick: () => { if (reh.done) newRehearsal(); reh.on = !reh.on; goLabel(); } }), h('button.second', { type: 'button', onclick: newRehearsal }, icon(ICONS.restart), 'Start again')),
        el.stats = h('div.stats'), el.cost = h('canvas.lens', { role: 'img', 'aria-label': 'Cost for each rehearsal' }),
        h('p.hint', null, 'The dashed outline is the honest performance from the same start. The act differs only a little. The full “Compare” mime used 16 parts of 100 moments with about 900 rehearsals each.'));
      goLabel();
    } else {
      const names = quiz.pair.map(x => x.id);
      const PAPER = { 'light-light': 50, 'heavy-heavy': 50, 'mime-mime': 50, 'heavy-light': 97, 'light-mime': 95.7, 'heavy-mime': 68.6 };
      const heavier = { 'heavy-light': 'heavy', 'light-mime': 'mime', 'heavy-mime': 'mime' }, key = [...names].sort().join('-');
      const nice = { light: 'an honest hopper with a light box', heavy: 'an honest hopper with a heavy box', mime: 'a mime with a light box' };
      const kids = [h('h2', null, 'Which box is heavier?'), h('p', null, 'In Experiment 2, 35 people saw 12 pairs of clips. They did not know that a hopper can pretend.'),
        h('div.answers', null, ...[0, 1].map(i => { const b = h('button.second', { type: 'button', disabled: quiz.answer != null, onclick: () => { quiz.answer = i; panel(); } }, 'Box ' + 'AB'[i]); if (quiz.answer === i) b.classList.add('chosen'); return b; }))];
      if (quiz.answer != null) {
        const a = names[quiz.answer], b = names[1 - quiz.answer];
        kids.push(h('div.reveal', null,
          h('p', null, `Box A: ${nice[names[0]]}. Box B: ${nice[names[1]]}.`),
          h('p', null, a === b ? 'Both clips are of the same type, so there is no correct answer. The paper reports chance level, 50 %.' : a === 'mime' ? 'The mime fooled you: its box is light.' : b === 'mime' ? 'You did not fall for the mime.' : a === 'heavy' ? 'Correct.' : 'This box is the light one.'),
          heavier[key] && h('p', null, `In the paper, ${PAPER[key]} % chose the ${heavier[key] === 'mime' ? 'mime' : 'heavy box'} in this pair.`),
          h('button.primary', { type: 'button', onclick: newQuiz }, icon(ICONS.right), 'Next pair')));
      }
      el.right.replaceChildren(...kids);
    }
  }
  function newQuiz() {
    const pick = () => TRACKS[(Math.random() * 3) | 0], a = pick(); let b = pick();
    if (a === b && Math.random() < 0.7) b = TRACKS[(TRACKS.indexOf(a) + 1 + ((Math.random() * 2) | 0)) % 3];
    quiz = { pair: [a, b], answer: null }; t = 0; playing = true; button(); panel();
  }

  /* ---- Live rehearsal ---- */
  const STEPS = 60, TOTAL = 300;
  function newRehearsal() {
    const tr = TRACKS[0], i = 300 + ((Math.random() * 200) | 0), s0 = { x: Float64Array.from(tr.x[i]), v: Float64Array.from(tr.v[i]) };
    reh = { s0, r: hill.rehearsal(s0, STEPS, Math.random, { iterations: TOTAL, rate: 0.05, weight: 60 }), n: 0, costs: [], on: false, done: false, frame: 0, honest: hill.roll(s0, { steps: STEPS }) };
    reh.show = reh.honest;
    goLabel();
  }
  const share = r => r.filter(f => f.errHeavy < f.errLight).length / r.length;
  const goLabel = () => el.go && el.go.replaceChildren(icon(reh.on ? ICONS.pause : ICONS.play), reh.done ? 'New part' : reh.on ? 'Pause' : 'Start to rehearse');
  function rehearse() {
    for (let q = 0; q < 2 && reh.on; q++) {
      reh.costs.push(reh.r.iterate()); reh.n++;
      if (reh.n >= TOTAL) { reh.on = false; reh.done = true; goLabel(); }
    }
    if (reh.n % 10 === 0 || reh.done) reh.show = hill.roll(reh.s0, { schedule: reh.r.best.schedule, steps: STEPS });
  }
  function drawRehearsal(g, w, hh) {
    const k = w / 60, cx = reh.s0.x[0], f = Math.floor(reh.frame) % STEPS, keep = { ...VIEW };
    VIEW.x0 = cx - 40; VIEW.x1 = cx + 20;
    const base = hh * 0.78 + tanT * cx * k;
    const s = track(g, w, base, reh.show[f].x, { color: TRACKS[2].color, scale: k });
    if (reh.n) track(g, w, base, reh.honest[f].x, { ground: false, dashed: true, scale: k });
    const p = share(reh.show.slice(0, STEPS));
    meter(g, Math.max(8, s.X(18) - 10), Math.min(s.Y(18), s.Y(12)) - 62, p, `heavy fits in ${Math.round(p * 100)} %`);
    Object.assign(VIEW, keep);
    el.stats.replaceChildren(...[[reh.n, 'rehearsals'], [Math.round(share(reh.honest) * 100) + ' %', 'heavy fits: honest'], [Math.round(p * 100) + ' %', 'heavy fits: act']].map(([v, l]) => h('div', null, h('b', null, v), h('span', null, l))));
    const c = fitCanvas(el.cost), cs = reh.costs;
    c.g.font = '12px Bricolage, sans-serif'; c.g.fillStyle = COLORS.muted; c.g.fillText('Cost of each rehearsal', 8, 18);
    if (cs.length > 1) { const lo = Math.min(...cs), hi = Math.max(...cs); c.g.strokeStyle = TRACKS[2].color; c.g.lineWidth = 2; c.g.beginPath(); cs.forEach((v, i) => c.g.lineTo(8 + i / TOTAL * (c.w - 16), 28 + (1 - (v - lo) / (hi - lo || 1)) * (c.h - 40))); c.g.stroke(); }
  }

  function setMode(m) {
    mode = m;
    el.intro.textContent = { compare: 'One viewer watches three hoppers. Select a track to look inside the viewer.', rehearse: 'Watch the storyteller invent the act: the same light box, but a body that seems to struggle.', quiz: 'Watch both clips and trust your eyes.' }[m];
    el.chartBox.hidden = m !== 'compare'; el.transport.hidden = m === 'rehearse';
    if (m === 'quiz') newQuiz(); if (m === 'rehearse' && !reh) newRehearsal();
    if (m === 'compare') { t = 0; playing = !reduceMotion; button(); }
    panel(); draw();
  }
  function loop(now) {
    if (!active) return;
    const dt = Math.max(0, Math.min(50, now - last)); last = now;
    if (mode === 'rehearse') { if (reh.on) rehearse(); reh.frame += dt / 1000 * 60; draw(); }
    else if (playing) { t += dt / 1000 * 120 * speed; if (t >= N - 1) { t = N - 1; playing = false; button(); } draw(); }
    requestAnimationFrame(loop);
  }
  new ResizeObserver(draw).observe(el.canvas);
  setMode('compare');
  return { enter() { active = true; last = performance.now(); button(); draw(); requestAnimationFrame(loop); }, leave() { active = false; }, TRACKS };
};

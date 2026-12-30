/* The storyteller: beam search over scripts, one level at a time. */
'use strict';
(function () {
  const E = Engine;
  const f = (n, sub) => `f<sub>${n}</sub>(σ) = ${sub}`;
  const P = 'P(ρ&nbsp;&gt;&nbsp;0 | σ<sub>1:t</sub>)', N = 'P(ρ&nbsp;&lt;&nbsp;0 | σ<sub>1:t</sub>)';
  const STORIES = {
    help: ['Helping', 'help', f('help', `Σ<sub>t</sub> ${P}`), 'The audience must believe at every moment that the robot helps.', 'belief “helps”'],
    hinder: ['Hindering', 'hinder', f('hinder', `Σ<sub>t</sub> ${N}`), 'The audience must believe at every moment that the robot hinders.', 'belief “hinders”'],
    indifferent: ['Indifferent', 'indifferent', f('indiff', 'Σ<sub>t</sub> P(ρ&nbsp;=&nbsp;0 | σ<sub>1:t</sub>)'), 'The audience must believe that the robot does not care about the cheese.', 'belief “indifferent”'],
    twist: ['Plot twist', 'hinder', f('twist', `Σ<sub>t≤T/2</sub> ${P} + Σ<sub>t&gt;T/2</sub> ${N}`), 'First a helper. In the second half, an enemy.', 'belief that fits this half'],
    untwist: ['Reverse twist', 'help', f('twist', `Σ<sub>t≤T/2</sub> ${N} + Σ<sub>t&gt;T/2</sub> ${P}`), 'First an enemy. In the second half, a helper.', 'belief that fits this half'],
    irony: ['Irony', 'indifferent', f('irony', 'Σ<sub>t</sub> P(G<sub>cheese</sub>&nbsp;=&nbsp;green) + P(ρ&nbsp;&lt;&nbsp;0 | green) + P(ρ&nbsp;&gt;&nbsp;0 | pink)'), 'The cheese wants green. The robot would be a helper if the cheese wanted pink. The robot is wrong and the audience knows it.', 'mean of the three beliefs'],
    arc: ['Rise, fall, rise', 'help', f('arc', 'Σ<sub>t</sub> sin(3π·t/T) · E[V<sub>robot</sub>(s<sub>t</sub>)] − 0.1 · KL'), 'The fortune of the robot follows a wave. The storyteller can also drop a table from the sky.', 'fortune of the robot'],
    flashHelp: ['Flashback: help', 'help', 'f(σ) = f<sub>help</sub>(c(σ))', 'You see the robot push the cheese to the right, away from both tiles. Find a past that makes this push helpful. This needs a table in the passage between the tiles, so that the way around the right side is the only way. “Try scenes” puts it there.', 'belief “helps”'],
    flashHinder: ['Flashback: hinder', 'hinder', 'f(σ) = f<sub>hinder</sub>(c(σ))', 'The same push to the right. Find an earlier story that makes it an attack.', 'belief “hinders”'],
  };
  App.STORIES = STORIES;
  let name = 'help', width = 4, horizon = 12, castN = 200, clear = true;

  // A push needs only a short past. A longer one makes the search fill the time with detours.
  const LENGTH = { story: 12, flash: 5 };
  App.buildSearch = (driver, K) => {
    const { model, COLORS } = K;
    let beam, levels, winner, playable = false, busy = false, run = 0, shows = 0, hover = null, cast = null, anim = 1;
    const color = () => COLORS[STORIES[name][1]];
    const el = {};
    const slider = (label, min, max, value, unit, set) => {
      const out = h('output', null, unit(value));
      return h('label.slider', null, h('span', null, label, out), h('input', { type: 'range', min, max, value, 'aria-label': label, oninput: e => { set(+e.target.value); out.textContent = unit(+e.target.value); restart(); } }));
    };
    driver.replaceChildren(
      h('div.stories', { role: 'group', 'aria-label': 'Story goal' }, ...Object.entries(STORIES).map(([k, s]) => { const b = h('button.chip', { type: 'button', 'aria-pressed': String(k === name), onclick: () => { pick(k); $$('.chip', driver).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.k === k))); restart(); } }, s[0]); b.dataset.k = k; return b; })),
      h('div.goal', null, el.formula = h('p.math'), el.about = h('p')),
      h('div.sliders', null,
        slider('Beam width', 1, 12, width, v => v === 1 ? '1 script' : v + ' scripts', v => { width = v; }),
        slider('Length', 4, 20, horizon, v => v + ' turns', v => { horizon = v; })),
      h('label.check', null, h('input', { type: 'checkbox', checked: clear, onchange: e => { clear = e.target.checked; restart(); } }), 'Keep the characters in character (our addition). Without it, you see the score of the paper: when the audience is sure, standing still is enough.'),
      h('div.row', null,
        el.step = h('button.second', { type: 'button', onclick: () => level(true) }, icon(ICONS.step), 'One level'),
        el.run = h('button.second', { type: 'button', onclick: runAll }, icon(ICONS.play), 'Search this scene'),
        el.cast = h('button.primary', { type: 'button', onclick: casting }, icon(ICONS.shuffle), `Try ${castN} scenes`)),
      h('div.tree', null, el.axis = h('p.axis'),
        el.canvas = h('canvas', { role: 'img', 'aria-label': 'Search tree: each dot is one possible turn' }),
        el.note = h('p.tree-note', { 'aria-live': 'polite' })),
      el.board = h('ol.board'));

    function pick(k) {
      const kind = n => E.objectives[n].flash ? 'flash' : 'story';
      LENGTH[kind(name)] = horizon;
      horizon = LENGTH[kind(k)]; name = k;
      const input = $('input[aria-label=Length]', driver);
      input.value = horizon; $('output', input.parentNode).textContent = horizon + ' turns';
    }
    function restart() {
      run++; busy = false; cast = null; winner = null; levels = []; hover = null;
      beam = [E.rootNode(K.start)];
      el.formula.innerHTML = STORIES[name][2];
      el.about.textContent = STORIES[name][3];
      el.axis.textContent = `Height of a dot: ${STORIES[name][4]}. From left to right: turns.`;
      say(`Each dot will be one possible turn: a cheese action, its luck and a robot action. That gives up to 45 per script.`);
      el.board.replaceChildren();
      buttons(); draw();
    }
    const say = t => { el.note.textContent = t; };
    function buttons() {
      const end = beam[0].depth >= horizon;
      el.step.disabled = busy || end; el.run.disabled = busy || !!winner && !playable; el.cast.disabled = busy;
      el.run.replaceChildren(icon(ICONS.play), !winner ? 'Search this scene' : playable ? 'Play the best script' : 'Nothing to play');
    }
    /** One level in three visible phases: expand, score, prune. */
    async function level(slow) {
      const my = run;
      busy = true; buttons();
      const parents = beam.length, res = E.beamLevel(model, beam, name, horizon, width, clear);
      const lv = { ...res, phase: 0 };
      levels.push(lv);
      const ms = slow ? 520 : 130 / K.speed, live = fn => t => { if (my === run) { anim = t; fn && fn(t); draw(); } };
      if (slow) say(`Expand: ${parents} ${parents === 1 ? 'script' : 'scripts'} → ${res.all.length} longer scripts.`);
      await tween(ms, live());
      lv.phase = 1;
      if (slow && my === run) say('Score: the audience model watches each script. High dots fit the story goal now. The score adds up all moments.');
      await tween(ms, live());
      if (slow) await wait(500);
      lv.phase = 2;
      await tween(ms, live());
      if (my !== run) return false;
      beam = res.kept;
      say(`Prune: keep the best ${res.kept.length} of ${res.all.length}. ${res.all.length - res.kept.length} scripts are gone for ever.`);
      drawBoard(res);
      busy = false; buttons();
      if (beam[0].depth >= horizon) finish();
      return true;
    }
    function finish() {
      winner = beam[0];
      playable = !E.objectives[name].flash || E.explainPush(model, winner).moved; // if not, the note below the tree says why
      const total = levels.reduce((z, l) => z + l.all.length, 0);
      el.note.replaceChildren(`Finished. The audience model watched ${total.toLocaleString('en')} scripts. A full search needs about 45`, h('sup', null, horizon), ' ≈ 10', h('sup', null, Math.round(horizon * Math.log10(45))), ' scripts.', E.objectives[name].flash ? h('b', null, ' ' + verdict()) : '');
      buttons(); draw();
    }
    async function runAll() {
      if (winner) return show();
      const my = run;
      while (my === run && beam[0].depth < horizon) if (!await level(false)) return;
      const seen = shows;
      await wait(500);
      if (my === run && seen === shows) show(); // not again if the user was faster
    }
    async function show() {
      if (!playable) return;
      const my = run, id = ++shows, flash = E.objectives[name].flash;
      // The story is over when both characters only stay. Do not play these turns.
      let end = winner;
      const idle = n => n.turn.ca === E.STAY && n.turn.ra === E.STAY;
      if (clear && !flash) while (end.depth > 1 && idle(end) && idle(end.parent)) end = end.parent;
      const list = K.framesOf(end, flash ? E.FLASH : null);
      K.load(list); // the tree stays, because only a new scene resets it
      if (!flash) return K.play(true);
      const on = () => my === run && id === shows && el.canvas.isConnected;
      // The glimpse is a scene of its own: the audience has not seen the past yet.
      const now = E.rootNode(winner.s), glimpse = K.framesOf({ s: winner.s, parent: now, turn: E.FLASH, depth: 1 });
      K.load(glimpse);
      await K.card('First, one glimpse', 'The robot pushes the cheese to the right. Why?', 2000);
      if (!on()) return;
      K.go(1);
      await K.go(2, 600);
      await wait(1600);
      if (!on()) return;
      await K.card('Some moments before …', '', 1500);
      if (!on()) return;
      K.load(list.slice(0, -2));
      await K.play(true);
      if (!on()) return;
      const at = K.cur, paused = at < list.length - 3;
      K.load(list); K.go(at);
      if (paused) return;
      await K.card('Now the same push again', '', 1300);
      if (!on()) return;
      K.go(list.length - 2);
      await K.go(list.length - 1, 600);
    }
    /** Does the past really explain the push? */
    function verdict() {
      const x = E.explainPush(model, winner), k = STORIES[name][1], word = k + 's';
      if (!x.moved) return 'The best script from this scene does not end with a push, so there is nothing to play. Try other scenes.';
      const text = `The push alone: ${word} ${pct(x.alone[k])}. With the past: ${pct(x.past[k])}.`;
      return x.past[k] > 0.8 && x.fit > 0.3 ? text : `${text} But the past does not explain the push: the believed robot would push with only ${pct(x.fit)}. Try other scenes.`;
    }
    /** The authors start from many random settings and keep the best story. */
    async function casting() {
      restart();
      if (name === 'flashHelp' && !model.hasTable) return say('This story needs a table. The page still solves the scenes with a table. Try again in a moment.');
      const my = run, rand = Math.random;
      busy = true; buttons();
      cast = { scores: [], best: null };
      const w = name.startsWith('flash') ? Math.max(3, width) : 1;
      for (let i = 0; i < castN; i++) {
        const s0 = E.dealScene(rand, name, model.hasTable), end = E.search(model, s0, name, horizon, w, clear);
        cast.scores.push(end.score);
        if (!cast.best || end.score > cast.best.score) { cast.best = end; cast.s0 = s0; K.peek(E.rootNode(s0)); }
        if (i % 4 === 3) { say(`Scene ${i + 1} of ${castN}. Each scene gets its own search. Best score: ${cast.best.score.toFixed(1)}.`); draw(); await new Promise(r => setTimeout(r, 16)); if (my !== run) return K.unpeek(); }
      }
      const s0 = cast.s0;
      say(`Best scene found. Now the same search again, level by level.`);
      await wait(1100);
      if (my !== run) return;
      K.load([{ s: s0, s0, who: null, b: E.uniform(), sum: E.summary(E.uniform()), next: 'cheese' }]);
      cast = null; busy = false; beam = [E.rootNode(s0)]; levels = [];
      runAll();
    }

    const turnText = t => t.deus != null ? 'A table falls' : `cheese ${E.ACTIONS[t.ca]}${t.ok ? '' : ' (slips)'}, robot ${E.ACTIONS[t.ra]}`;
    function drawBoard({ all, kept }) {
      const cut = all.filter(n => !n.kept).slice(0, 2);
      const on = n => () => { hover = n; K.peek(n); draw(); }, off = () => { hover = null; K.unpeek(); draw(); };
      const row = (n, cls) => h('li.' + cls, { tabIndex: 0, onpointerenter: on(n), onpointerleave: off, onfocus: on(n), onblur: off }, h('span', null, turnText(n.turn)), h('b', null, n.score.toFixed(2)));
      el.board.replaceChildren(h('li.head', null, h('span', null, `Best turns at level ${kept[0].depth}`), h('b', null, 'Score')), ...kept.slice(0, 4).map(n => row(n, 'kept')), ...cut.map(n => row(n, 'cut')));
    }

    /* Tree: x = turn, y = belief that the story wants now (0 to 1). */
    const L = 34, R = 10, TOP = 12, BOT = 22;
    let W = 0, HH = 0;
    const colW = () => (W - L - R) / horizon;
    const posX = n => n.depth ? L + colW() * (n.depth - 0.35) - n.spread * colW() * 0.5 : L + 2;
    const posY = n => TOP + (1 - (n.depth ? n.show : 0.35)) * (HH - TOP - BOT);
    function draw() {
      if (!el.canvas.isConnected) return;
      const { g, w, h: hh } = fitCanvas(el.canvas); W = w; HH = hh;
      g.font = '12px Bricolage, sans-serif'; g.lineWidth = 1;
      if (cast) return drawCast(g);
      g.strokeStyle = COLORS.line; g.fillStyle = COLORS.muted; g.textAlign = 'right';
      for (const p of [0, 0.5, 1]) { const y = TOP + (1 - p) * (hh - TOP - BOT); g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke(); g.fillText(p === 0.5 ? '½' : p, L - 8, y + 4); }
      g.textAlign = 'center';
      for (let t = 1; t <= horizon; t++) if (horizon <= 12 || t % 2 === 0) g.fillText(t, L + colW() * (t - 0.6), hh - 5);
      
      const c = color(), last = levels.at(-1);
      for (const lv of levels) {
        const now = lv === last ? lv.phase + anim : 3;
        lv.all.forEach((n, i) => { if (n.spread == null) n.spread = ((i * 0.618034) % 1); });
        for (const n of lv.all) {
          const grow = Math.min(1, now), score = Math.max(0, Math.min(1, now - 1)), prune = Math.max(0, Math.min(1, now - 2));
          const px = posX(n.parent), py = posY(n.parent), x = px + (posX(n) - px) * grow, fan = py + (n.spread - 0.5) * 90 * grow, y = fan + (posY(n) - fan) * score;
          n.px = x; n.py = y;
          const lost = !n.kept;
          if (lost && prune < 1) { g.globalAlpha = 0.16 * (1 - prune); g.strokeStyle = COLORS.muted; g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); }
          if (!lost) { g.globalAlpha = 0.3 + 0.4 * prune; g.strokeStyle = c; g.lineWidth = 1 + prune; g.beginPath(); g.moveTo(px, py); g.bezierCurveTo((px + x) / 2, py, (px + x) / 2, y, x, y); g.stroke(); g.lineWidth = 1; }
          g.globalAlpha = lost ? 0.75 - 0.5 * prune : 1; g.fillStyle = lost ? (prune > 0.5 ? '#8b9893' : c) : c;
          g.beginPath(); g.arc(x, y, lost ? 2.6 - prune * 0.6 : 2.6 + 2.2 * prune, 0, 7); g.fill();
        }
      }
      g.globalAlpha = 1; g.fillStyle = COLORS.ink;
      g.beginPath(); g.arc(posX(beam[0].depth ? E.pathOf(beam[0])[0].parent : beam[0]), posY({ depth: 0 }), 5, 0, 7); g.fill();
      const lineTo = (n, col, lw) => { const p = E.pathOf(n); if (!p.length) return; g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); g.moveTo(posX(p[0].parent), posY(p[0].parent)); for (const k of p) g.bezierCurveTo((posX(k.parent) + posX(k)) / 2, posY(k.parent), (posX(k.parent) + posX(k)) / 2, posY(k), posX(k), posY(k)); g.stroke(); };
      if (winner) lineTo(winner, COLORS.ink, 2.5);
      if (hover) { lineTo(hover, '#e08a00', 2.5); g.fillStyle = '#e08a00'; g.beginPath(); g.arc(posX(hover), posY(hover), 6, 0, 7); g.fill(); }
    }
    function drawCast(g) {
      const s = cast.scores, lo = Math.min(...s), hi = Math.max(...s), X = v => L + (v - lo) / (hi - lo || 1) * (W - L - R - 10), stack = {};
      g.fillStyle = COLORS.muted; g.textAlign = 'left'; g.fillText('Final score of the best script from each random scene', L, 24);
      for (const v of s) {
        const k = Math.round(X(v) / 7), n = stack[k] = (stack[k] || 0) + 1;
        g.fillStyle = v === hi ? COLORS.ink : color(); g.globalAlpha = v === hi ? 1 : 0.65;
        g.beginPath(); g.arc(k * 7, HH - BOT - 6 - ((n - 1) * 7) % (HH - 70), v === hi ? 5 : 3, 0, 7); g.fill();
      }
      g.globalAlpha = 1; g.strokeStyle = COLORS.line; g.beginPath(); g.moveTo(L, HH - BOT); g.lineTo(W - R, HH - BOT); g.stroke();
      g.fillStyle = COLORS.muted; g.fillText(lo.toFixed(1), L, HH - 5); g.textAlign = 'right'; g.fillText(hi.toFixed(1), W - R, HH - 5);
    }
    el.canvas.onpointermove = e => {
      if (cast || busy) return;
      const r = el.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      let best = null, d = 14;
      for (const lv of levels) for (const n of lv.all) { const k = Math.hypot(n.px - x, n.py - y) - (n.kept ? 3 : 0); if (k < d) { d = k; best = n; } }
      if (best !== hover) { hover = best; best ? K.peek(best) : K.unpeek(); draw(); }
      if (!best) return tip.hide();
      tip.show(e.clientX, e.clientY, h('b', null, `Turn ${best.depth}: ${turnText(best.turn)}`),
        h('span', null, `Score ${best.score.toFixed(2)}${best.kept ? ' (kept)' : ' (pruned)'}`),
        h('span.dim', null, `this turn: story ${best.terms.goal.toFixed(2)} + characters look rational ${best.terms.rational.toFixed(2)}${best.terms.style ? ` ; out of character ${num(best.terms.style)}` : ''}${best.luck ? ` ; luck ${num(best.luck)}` : ''}`));
    };
    el.canvas.onpointerleave = () => { tip.hide(); if (hover) { hover = null; K.unpeek(); draw(); } };
    new ResizeObserver(draw).observe(el.canvas);
    restart();
    /** `reset`: the scene changed. `play`: the big play button, when no script is loaded yet. */
    return { reset: restart, play: () => { if (!busy) runAll(); } };
  };
})();

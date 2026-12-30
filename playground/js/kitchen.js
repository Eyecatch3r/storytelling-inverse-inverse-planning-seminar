/* Kitchen lab. One stage and one audience. Three ways to choose the actions:
   you, the planner (acts IN the scene) or the storyteller (acts OUT the scene). */
'use strict';
const App = {};
(function () {
  const E = Engine, model = E.createModel();
  const ALIGN = [['help', 'helps'], ['indifferent', 'is indifferent'], ['hinder', 'hinders']];
  const GOAL = { [E.PINK]: 'pink', [E.GREEN]: 'green', [E.NONE]: 'none' };
  const ACT = { right: 'right', left: 'left', up: 'away', down: 'closer', stay: 'stay' };

  const frame0 = s => ({ s, s0: s, who: null, b: E.uniform(), sum: E.summary(E.uniform()), next: 'cheese' });
  let frames = [], cur = 0, mode = 'you', stage, speed = 1, luck = 'dice', playing = false, playRun = 0, picked = null, showMind = false;
  let truth = { ag: E.PINK, bg: E.NONE, rho: 3 }, bayesRun = 0, onScript = null, mission = null, done = new Set(), previews = null;

  /* ---- Script: a list of observations ---- */
  function observeAction(f, a, ok) {
    if (f.next === 'cheese') {
      const to = E.cheeseStep(f.s, a), s = ok ? to : f.s, rec = model.observe(f.b, f.s, 'cheese', a);
      return { s0: f.s, s, who: 'cheese', a, ok, blocked: a !== E.STAY && to === f.s, rec, b: rec.post, sum: E.summary(rec.post), next: 'robot' };
    }
    const s = E.robotStep(f.s, a), rec = model.observe(f.b, f.s, 'robot', a);
    return { s0: f.s, s, who: 'robot', a, ok: true, blocked: a !== E.STAY && s === f.s, rec, b: rec.post, sum: E.summary(rec.post), next: 'cheese' };
  }
  const tableFalls = (f, c) => ({ s0: f.s, s: E.pack(E.cheeseOf(f.s), E.robotOf(f.s), c), who: 'table', b: f.b, sum: f.sum, next: 'cheese' });
  /** Turns a search result into frames. */
  function framesOf(node, extra) {
    const path = E.pathOf(node), out = [frame0(path[0].parent.s)];
    const add = t => {
      if (t.deus != null) return out.push(tableFalls(out.at(-1), t.deus));
      out.push(observeAction(out.at(-1), t.ca, t.ok));
      out.push(observeAction(out.at(-1), t.ra, true));
    };
    path.forEach(n => add(n.turn));
    if (extra) add(extra);
    return out;
  }
  function describe(f) {
    if (!f.who) return 'The scene starts. The audience knows nothing yet.';
    if (f.who === 'table') return 'A table falls from the sky. No character expected it.';
    const name = f.who === 'cheese' ? 'The cheese' : 'The robot', dir = E.ACTIONS[f.a];
    if (f.a === E.STAY) return `${name} stays.`;
    if (f.blocked) return `${name} tries to go ${ACT[dir]}, but the way is blocked.`;
    if (!f.ok) return `The cheese tries to go ${ACT[dir]}, but it slips (40 % chance).`;
    if (f.who === 'robot' && E.cheeseOf(f.s) !== E.cheeseOf(f.s0)) return `The robot pushes the cheese ${ACT[dir]}.`;
    if (f.who === 'robot' && E.tableOf(f.s) !== E.tableOf(f.s0)) return `The robot pushes the table ${ACT[dir]}.`;
    return `${name} goes ${ACT[dir]}.`;
  }
  const mindText = m => {
    const want = c => c === 'none' ? 'no tile for itself' : c;
    const how = { 3: 'strongly helps', 1: 'helps', 0: 'ignores', '-1': 'hinders', '-3': 'strongly hinders' }[m.rho];
    if (!m.rational && m.rational !== undefined) return [!m.ratA && 'The cheese acts at random.', !m.ratB && 'The robot acts at random.', m.ratA && `The cheese wants ${want(GOAL[m.ag])}.`, m.ratB && `The robot wants ${want(GOAL[m.bg])}.`].filter(Boolean).join(' ');
    return `The cheese wants ${want(GOAL[m.ag])}. The robot wants ${want(GOAL[m.bg])} and ${how} the cheese.`;
  };

  /* ---- Page skeleton ---- */
  const el = {};
  function build(root) {
    el.stage = h('div.stage', null,
      el.card = h('div.card', { hidden: true }),
      h('div.stage-tools', null,
        el.undo = h('button.ghost', { type: 'button', title: 'Undo the last observation', onclick: undo }, icon(ICONS.undo), 'Undo'),
        h('button.ghost', { type: 'button', title: 'Back to the start of the scene', onclick: () => reset(frames[0].s) }, icon(ICONS.restart), 'Restart'),
        h('button.ghost', { type: 'button', title: 'New random positions', onclick: shuffle }, icon(ICONS.shuffle), 'New scene'),
        el.table = h('button.ghost', { type: 'button', disabled: true, 'aria-pressed': 'false', onclick: toggleTable }, 'Table')),
      el.caption = h('p.caption', { 'aria-live': 'polite' }));
    const who = segmented('Who chooses the actions?', [['you', 'You'], ['planner', 'The planner'], ['story', 'The storyteller']], mode, setMode);
    el.who = who;
    el.whoText = h('p.who-text');
    root.append(
      h('div.left', null,
        h('div.who', null, h('h2', null, 'Who chooses the actions?'), who, el.whoText),
        el.stage,
        el.time = h('div.timeline')),
      h('div.right', null, el.driver = h('div.driver'), el.mind = h('div.mind')));
    buildTimeline(); buildMind();
    stage = App.stage = createStage(el.stage);
    stage.onCell = c => {
      const f = frames[cur], from = f.next === 'cheese' ? E.cheeseOf(f.s) : E.robotOf(f.s);
      if (mode !== 'you' || playing) return;
      if (c === from) return act(E.STAY);
      const d = E.near[from].indexOf(c);
      if (d >= 0) act(d);
    };
    stage.onHover = c => {
      if (mode !== 'you' || playing) return;
      const f = frames[cur], from = f.next === 'cheese' ? E.cheeseOf(f.s) : E.robotOf(f.s);
      preview(c < 0 ? null : c === from ? E.STAY : E.near[from].indexOf(c) >= 0 ? E.near[from].indexOf(c) : null);
    };
  }

  /* ---- Moves ---- */
  function append(f, ms, slow) {
    frames.length = cur + 1;
    frames.push(f);
    return go(cur + 1, ms, slow);
  }
  /** Goes to observation i. With `ms`, the stage and the mathematics are animated. */
  function go(i, ms = 0, slow = false) {
    cur = Math.max(0, Math.min(frames.length - 1, i));
    const f = frames[cur];
    el.caption.textContent = describe(f);
    drawTimeline();
    drawSummary(f.sum);
    const moves = ms ? stage.animate(f, ms) : (stage.setState(f.s), null);
    const maths = playBayes(f, slow ? 2200 : ms ? Math.min(700, ms * 1.2) : 0);
    if (mode === 'you') drawPad();
    drawArrows();
    el.undo.disabled = cur === 0;
    el.table.setAttribute('aria-pressed', E.tableOf(f.s) !== E.NO_TABLE);
    if (el.truth) drawTruth();
    return Promise.all([moves, slow ? null : maths]);
  }
  function act(a) {
    if (playing) return;
    const f = frames[cur], ok = f.next === 'robot' || a === E.STAY || luck === 'works' || (luck === 'dice' && Math.random() < E.P_OK);
    stage.ghost();
    append(observeAction(f, a, ok), 380, true);
    checkMission();
  }
  function undo() { stop(); if (cur > 0) { cur--; frames.length = cur + 1; go(cur); } }
  function reset(s) { stop(); picked = null; frames = [frame0(s)]; go(0); if (onScript) onScript.reset(); }
  function shuffle() { const t = E.tableOf(frames[0].s) !== E.NO_TABLE; mission = null; reset(E.randomState(Math.random, t)); if (mode === 'you') drawDriver(); }
  function toggleTable() {
    const f = frames[0], a = E.cheeseOf(f.s), b = E.robotOf(f.s);
    if (E.tableOf(f.s) !== E.NO_TABLE) return reset(E.pack(a, b, E.NO_TABLE));
    const spots = [E.cell(1, 3), E.cell(8, 5), E.cell(3, 1), E.cell(8, 1)].filter(c => c !== a && c !== b);
    reset(E.pack(a, b, spots[0]));
  }
  function stop() { playing = false; playRun++; el.play && drawPlay(); }
  async function play(list) {
    if (playing) return stop();
    const my = ++playRun; // a stopped loop must not continue when a new one starts
    playing = true; drawPlay();
    if (!list && cur >= frames.length - 1 && !(mode === 'planner')) go(0);
    if (cur === 0) await wait(350);
    while (my === playRun) {
      if (cur >= frames.length - 1) {
        if (mode !== 'planner' || frames.length > 60) break;
        frames.push(plan(frames[cur]));
      }
      await go(cur + 1, 420 / speed);
      await wait(120 / speed);
    }
    if (my !== playRun) return;
    playing = false; drawPlay(); if (mode === 'you') drawPad();
  }

  function setMode(m) {
    stop(); mode = m; picked = null; mission = null;
    el.who.set(m); el.truth = null; onScript = null; previews = null;
    stage.ghost(); stage.setSpots();
    showMind = m === 'planner'; el.showMind.checked = showMind;
    el.whoText.textContent = {
      you: 'Move both characters. The audience asks: which minds make this move likely?',
      planner: 'Both characters do what is best for them. They do not think about the audience.',
      story: 'It searches for the script that gives the audience the right beliefs over time.',
    }[m];
    drawDriver();
    go(cur);
  }
  function drawDriver() {
    if (mode === 'you') driverYou(); else if (mode === 'planner') driverPlanner(); else onScript = App.buildSearch(el.driver, api);
  }

  /* ---- You ---- */
  const MISSIONS = [
    ['help', 'helpful', 'Goal: the audience is more than 90 % sure that the robot helps.', () => E.pack(E.cell(5, 5), E.cell(8, 5), E.NO_TABLE), fs => fs.at(-1).sum.align.help > 0.9],
    ['hinder', 'mean', 'Goal: the audience is more than 90 % sure that the robot hinders.', () => E.pack(E.cell(4, 1), E.cell(6, 4), E.NO_TABLE), fs => fs.at(-1).sum.align.hinder > 0.9],
    ['twist', 'helpful, then mean', 'Goal: first more than 90 % “helps”, then more than 90 % “hinders”. Hint: first keep the robot out of the way, then block the way. 16 moves are enough.', () => E.pack(E.cell(4, 1), E.cell(6, 1), E.NO_TABLE), fs => fs.at(-1).sum.align.hinder > 0.9 && fs.some(f => f.sum.align.help > 0.9)],
  ];
  function driverYou() {
    el.driver.replaceChildren(
      h('div.missions', null, h('span', null, 'Make the robot look:'), ...MISSIONS.map(([id, label]) => h('button.chip', { type: 'button', 'aria-pressed': String(mission === id), onclick: () => { const on = mission === id; if (!on) reset(MISSIONS.find(m => m[0] === id)[3]()); mission = on ? null : id; drawDriver(); drawPad(); } }, done.has(id) && icon(ICONS.check), label))),
      el.mission = h('p.mission', { hidden: !mission }, mission && MISSIONS.find(m => m[0] === mission)[2]),
      h('div.pad-row', null,
        el.pad = h('div.pad', { role: 'group', 'aria-label': 'Moves' }),
        h('div.pad-text', null, el.padTitle = h('h3'), el.padText = h('p'),
          el.luck = h('div.luck', null, h('span', null, 'Cheese steps:'), segmented('Cheese steps', [['dice', '60 % dice'], ['works', 'work'], ['fails', 'slip']], luck, v => { luck = v; })))));
    drawPad();
  }
  const miniBar = (sum, who) => {
    const parts = who === 'robot' ? ALIGN.map(([k]) => [k, sum.align[k]]) : [['pink', sum.cheese.pink], ['green', sum.cheese.green]];
    return h('span.mini', { 'aria-hidden': 'true' }, ...parts.map(([k, v]) => h('i', { style: `width:${v * 100}%;background:${COLORS[k]}` })));
  };
  function drawPad() {
    if (!el.pad || !el.pad.isConnected) return;
    const f = frames[cur], who = f.next, from = who === 'cheese' ? E.cheeseOf(f.s) : E.robotOf(f.s);
    previews = E.ACTIONS.map((_, a) => E.summary(model.observe(f.b, f.s, who, a).post));
    const best = [...E.ACTIONS.keys()].map(a => who === 'robot' ? ['help', 'indifferent', 'hinder'].reduce((x, y) => previews[a].align[x] >= previews[a].align[y] ? x : y) : previews[a].cheese.pink >= previews[a].cheese.green ? 'pink' : 'green');
    const verb = { help: 'helps', hinder: 'hinders', indifferent: 'ignores', pink: 'pink', green: 'green' };
    const focused = el.pad.contains(document.activeElement) ? document.activeElement.dataset.a : null;
    el.pad.replaceChildren(...E.ACTIONS.map((name, a) => {
      const p = who === 'robot' ? previews[a].align[best[a]] : previews[a].cheese[best[a]];
      const b = h('button.move.' + name, {
        type: 'button', 'aria-label': `${who} ${ACT[name]}: audience would believe ${verb[best[a]]} ${pct(p)}`, onclick: () => act(a),
        onpointerenter: () => preview(a), onpointerleave: () => preview(null), onfocus: () => preview(a), onblur: () => preview(null),
      }, icon(ICONS[name]), h('span.pv', null, `${verb[best[a]]} ${pct(p)}`), miniBar(previews[a], who));
      b.dataset.a = a;
      return b;
    }));
    if (focused != null) el.pad.children[focused].focus({ preventScroll: true });
    el.padTitle.textContent = who === 'cheese' ? 'The cheese moves' : 'The robot moves';
    el.padText.replaceChildren(...who === 'cheese'
      ? [h('span.keys', null, 'Use the arrow keys, the buttons or a click on the floor. The space bar means “stay”. '), h('span.touch', null, 'Use the buttons or tap the floor. '), 'Each button shows which tile the audience would then expect.']
      : ['Each button shows what the audience would then believe about the robot. To choose by this number is already inverse inverse planning.']);
    el.luck.hidden = who !== 'cheese';
    stage.setSpots(playing ? null : E.near[from].map((c, d) => (who === 'cheese' ? E.cheeseStep(f.s, d) : E.robotStep(f.s, d)) !== f.s ? c : -1));
  }
  function preview(a) {
    const f = frames[cur];
    if (mode !== 'you' || playing || a == null || !previews) { stage.ghost(); return drawSummary(f.sum); }
    const s = f.next === 'cheese' ? E.cheeseStep(f.s, a) : E.robotStep(f.s, a);
    if (s !== f.s) stage.ghost(f.next, f.next === 'cheese' ? E.cheeseOf(s) : E.robotOf(s), a); else stage.ghost();
    drawSummary(previews[a], true);
  }
  function checkMission() {
    const m = mission && MISSIONS.find(x => x[0] === mission);
    if (!m || !m[4](frames.slice(0, cur + 1))) return;
    done.add(m[0]); mission = null;
    const moves = cur;
    drawDriver();
    el.mission.hidden = false;
    el.mission.classList.add('won');
    el.mission.replaceChildren(icon(ICONS.check), `Done in ${moves} moves. Now let the storyteller do the same and compare.`);
  }

  /* ---- Planner: argmax of Q for the true minds ---- */
  function truthHyp() { return E.hyps.find(x => x.rational && x.ag === truth.ag && x.bg === truth.bg && x.rho === truth.rho); }
  function plan(f) {
    const a = E.argmax(model.Q(f.s, f.next, truthHyp()));
    return observeAction(f, a, f.next === 'robot' || a === E.STAY || Math.random() < E.P_OK);
  }
  function driverPlanner() {
    const change = (k, v) => { truth[k] = v; if (truth.rho === 0 && truth.bg === E.NONE) { truth.bg = E.GREEN; driverPlanner(); } reset(frames[0].s); };
    const dot = c => h('i.sw', { style: `background:${COLORS[c]}` });
    el.driver.replaceChildren(
      h('h3', null, 'The true minds (hidden from the audience)'),
      h('div.truth-grid', null,
        h('span', null, 'Cheese wants'), segmented('Cheese wants', [[E.PINK, [dot('pink'), 'Pink']], [E.GREEN, [dot('green'), 'Green']]], truth.ag, v => change('ag', v)),
        h('span', null, 'Robot wants'), segmented('Robot wants', [[E.PINK, [dot('pink'), 'Pink']], [E.GREEN, [dot('green'), 'Green']], [E.NONE, 'No tile']], truth.bg, v => change('bg', v)),
        h('span', null, 'Robot’s attitude ρ'), segmented('Attitude', [[-3, '−3'], [-1, '−1'], [0, '0'], [1, '+1'], [3, '+3']], truth.rho, v => change('rho', v))),
      h('p.hint', null, 'ρ is the weight of the cheese’s reward in the robot’s reward. +3 is a strong helper, −3 a strong enemy.'),
      h('div.row', null,
        h('button.primary', { type: 'button', onclick: () => { stop(); append(plan(frames[cur]), 420, true); } }, icon(ICONS.step), 'One move'),
        el.planPlay = h('button.second', { type: 'button', onclick: () => play() }),
        h('button.second', { type: 'button', title: 'A helper that also wants green. The cheese reaches pink alone, so the help stays invisible.', onclick: () => { truth = { ag: E.PINK, bg: E.GREEN, rho: 3 }; driverPlanner(); reset(E.pack(E.cell(3, 1), E.cell(7, 5), E.NO_TABLE)); } }, 'Scene like Figure 1')),
      el.truth = h('p.truth'));
    drawTruth(); drawPlay();
  }
  function drawTruth() {
    const k = truth.rho > 0 ? 'help' : truth.rho < 0 ? 'hinder' : 'indifferent', p = frames[cur].sum.align[k];
    const word = { help: 'helps', hinder: 'hinders', indifferent: 'is indifferent' }[k];
    el.truth.replaceChildren('Truth: the robot ', h('b', null, word), '. The audience gives this ', h('b', null, pct(p)), '. ',
      cur < 2 ? '' : p > 0.9 ? 'This scene shows the truth.' : p > 0.6 ? 'This scene shows it only partly.' : 'The plan works, but the scene does not show it.');
  }

  /* ---- Timeline: the three plots of Figures 1 and 2 ---- */
  const CHARTS = [
    ['Cheese goal', f => f.sum.cheese, [['pink', 'Pink'], ['green', 'Green']]],
    ['Robot goal', f => f.sum.robot, [['pink', 'Pink'], ['green', 'Green'], ['none', 'No tile']]],
    ['Robot attitude', f => f.sum.align, [['help', 'Helps'], ['indifferent', 'Indifferent'], ['hinder', 'Hinders']]],
  ];
  const CW = 260, CH = 92;
  function buildTimeline() {
    el.charts = CHARTS.map(([title, , series]) => {
      const s = svg('svg', { viewBox: `0 0 ${CW} ${CH}`, class: 'plot', role: 'img', 'aria-label': title + ' over time' });
      const box = h('figure', null, h('figcaption', null, h('b', null, title), ...series.map(([k, label]) => h('span.key', null, h('i.' + k, { style: `background:${COLORS[k]}` }), label))), s);
      const seek = e => { const r = s.getBoundingClientRect(), n = Math.max(12, frames.length - 1); return Math.round(((e.clientX - r.left) / r.width * CW - 6) / (CW - 12) * n); };
      s.onpointerdown = e => { stop(); s.setPointerCapture(e.pointerId); go(seek(e)); };
      s.onpointermove = e => {
        const i = Math.max(0, Math.min(frames.length - 1, seek(e))), f = frames[i];
        if (e.buttons) go(i);
        const d = CHARTS.find(c => c[0] === title)[1](f);
        tip.show(e.clientX, e.clientY, h('b', null, i ? `Observation ${i}` : 'Start'), h('span', null, describe(f)), ...series.map(([k, l]) => h('span.key', null, h('i.' + k, { style: `background:${COLORS[k]}` }), `${l} ${pct(d[k])}`)));
      };
      s.onpointerleave = () => tip.hide();
      return { s, box };
    });
    el.time.append(
      h('div.transport', null,
        el.play = h('button.primary.round', { type: 'button', 'aria-label': 'Play', onclick: () => { if (onScript && frames.length < 2) onScript.play(); else play(); } }),
        h('button.ghost', { type: 'button', 'aria-label': 'One observation back', onclick: () => { stop(); go(cur - 1); } }, icon(ICONS.left)),
        h('button.ghost', { type: 'button', 'aria-label': 'One observation forward', onclick: () => { stop(); if (cur < frames.length - 1) go(cur + 1, 420, true); } }, icon(ICONS.right)),
        el.count = h('span.count'),
        segmented('Speed', [[0.5, 'Slow'], [1, 'Normal'], [2.5, 'Fast']], 1, v => { speed = v; })),
      h('div.plots', null, ...el.charts.map(c => c.box)));
    drawPlay();
  }
  function drawPlay() { el.play.replaceChildren(icon(playing ? ICONS.pause : ICONS.play)); el.play.setAttribute('aria-label', playing ? 'Pause' : 'Play'); if (el.planPlay) el.planPlay.replaceChildren(icon(playing ? ICONS.pause : ICONS.play), playing ? 'Pause' : 'Play'); }
  function drawTimeline() {
    const n = Math.max(12, frames.length - 1), X = i => 6 + i / n * (CW - 12), Y = p => 6 + (1 - p) * (CH - 12);
    el.charts.forEach(({ s }, j) => {
      const [, get, series] = CHARTS[j];
      s.replaceChildren(
        ...[0, 0.5, 1].map(p => svg('line', { x1: 6, x2: CW - 6, y1: Y(p), y2: Y(p), class: 'grid' })),
        svg('line', { x1: X(cur), x2: X(cur), y1: 2, y2: CH - 2, class: 'head' }),
        ...series.map(([k]) => svg('path', { d: frames.map((f, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(get(f)[k]).toFixed(1)).join(''), stroke: COLORS[k], class: 'line' + (k === 'none' || k === 'indifferent' ? ' dash' : '') })),
        ...series.map(([k]) => svg('circle', { cx: X(cur), cy: Y(get(frames[cur])[k]), r: 4.5, fill: COLORS[k], class: 'dot' })));
    });
    el.count.textContent = `${cur} of ${frames.length - 1} observations`;
  }

  /* ---- The audience ---- */
  const COLS = [E.PINK, E.GREEN].flatMap(ag => [E.PINK, E.GREEN, E.NONE].map(bg => [ag, bg])), ROWS = [3, 1, 0, -1, -3];
  const rowColor = r => COLORS[r > 0 ? 'help' : r < 0 ? 'hinder' : 'indifferent'];
  function buildMind() {
    const bars = [
      ['robot', ['align', ALIGN.map(([k, l]) => [k, l])], 'Robot'],
      ['cheese', ['cheese', [['pink', 'wants pink'], ['green', 'wants green']]], 'Cheese'],
      ['own', ['robot', [['pink', 'wants pink'], ['green', 'wants green'], ['none', 'wants no tile']]], 'Robot goal'],
    ];
    el.bars = [];
    const look = hy => { picked = hy; drawMindDetail(); drawArrows(); };
    const cell = hy => h('b', { onpointerenter: e => cellTip(e, hy), onpointerleave: () => tip.hide(), onclick: () => look(hy) }, h('i', { style: `background:${hy.rational ? rowColor(hy.rho) : COLORS.muted}` }));
    /** `keys`: this matrix also works with the keyboard. One is enough, because the three share one selection. */
    const grid = (title, keys) => {
      const cells = [];
      const g = h('div.grid', { role: keys ? 'group' : 'img', 'aria-label': title });
      for (const r of ROWS) for (const [ag, bg] of COLS) {
        const hy = E.hyps.find(x => x.rational && x.rho === r && x.ag === ag && x.bg === bg);
        const c = hy ? cell(hy) : h('b.void');
        if (hy) cells[hy.i] = c;
        g.append(c);
      }
      const rnd = h('div.random', { title: 'Hypotheses with a character that acts at random' });
      for (const hy of E.hyps.filter(x => !x.rational)) { const c = cell(hy); cells[hy.i] = c; rnd.append(c); }
      if (keys) {
        const order = [...g.children, ...rnd.children];
        for (const hy of E.hyps) { cells[hy.i].setAttribute('role', 'button'); cells[hy.i].setAttribute('aria-label', mindText(hy)); }
        g.onkeydown = rnd.onkeydown = e => {
          const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 }[e.key];
          if (!d) return;
          e.preventDefault(); e.stopPropagation();
          let i = order.indexOf(e.target) + d;
          while (order[i] && order[i].className.includes('void')) i += d;
          if (order[i]) { look(E.hyps[cells.indexOf(order[i])]); order[i].focus(); }
        };
      }
      const foot = h('p.sum');
      return { box: h('div.matrix', null, h('h4', null, title), h('div.cols', { 'aria-hidden': 'true' }, ...COLS.map(([ag, bg]) => h('span', null, h('i', { style: `background:${COLORS[GOAL[ag]]}` }), h('i' + (bg === E.NONE ? '.no' : ''), { style: `background:${COLORS[GOAL[bg]]}` })))), g, rnd, foot), cells, foot };
    };
    el.prior = grid('Belief before'); el.like = grid('Fit of this move'); el.post = grid('Belief after', true);
    el.mind.append(
      h('h2', null, 'What the audience believes'),
      ...bars.map(([, [key, parts], title]) => {
        const segs = parts.map(([k, l]) => { const s = h('span' + (k === 'none' || k === 'indifferent' ? '.on-grey' : ''), { style: `background:${COLORS[k]}` }); s.dataset.l = l; return [k, s, l]; });
        el.bars.push({ key, segs });
        return h('div.bar-row', null, h('span.bar-name', null, title), h('div.bar', null, ...segs.map(x => x[1])));
      }),
      h('div.bayes', null,
        h('h3', null, 'Bayes’ rule for the last move'),
        el.obs = h('p.obs'),
        h('div.eq', null,
          h('div.rho', { 'aria-hidden': 'true' }, h('span', null, 'ρ'), ...ROWS.map(r => h('b', null, r > 0 ? '+' + r : r < 0 ? '−' + -r : '0')), h('em', null, 'random')),
          el.prior.box, h('span.op', null, '×'), el.like.box, h('span.op', null, '→'), el.post.box),
        h('p.legend', null, 'Each square is one pair of minds. The colored area is its probability. Columns, top tile: goal of the cheese. Bottom tile: goal of the robot (open = no tile). Select a square to look inside that mind.')),
      h('div.one', null,
        el.one = h('div'),
        h('label.check', null, el.showMind = h('input', { type: 'checkbox', onchange: e => { showMind = e.target.checked; drawArrows(); } }), 'Draw on the floor what the next character does with this mind')));
  }
  function drawSummary(sum, ghost) {
    el.mind.classList.toggle('ghosted', !!ghost);
    const width = el.bars[0].segs[0][1].parentNode.clientWidth || 400;
    for (const { key, segs } of el.bars) for (const [k, s, l] of segs) {
      const p = sum[key][k], room = p * width;
      s.style.flexGrow = Math.max(p, 0.0001);
      const text = [l, l.replace('wants ', '')].map(x => `${x} ${pct(p)}`).find(x => room > x.length * 7.2 + 8);
      s.textContent = text || (room > 40 ? pct(p) : '');
      s.title = `${l} ${pct(p)}`;
    }
  }
  const area = (cells, vals) => { for (const x of E.hyps) cells[x.i].firstChild.style.transform = `scale(${Math.sqrt(Math.max(0, vals[x.i])).toFixed(4)})`; };
  /** Prior -> likelihood -> product -> divide by the sum. The page shows every step. */
  async function playBayes(f, ms) {
    const run = ++bayesRun, on = () => run === bayesRun;
    drawMindDetail();
    if (!f.rec) {
      el.obs.textContent = f.who === 'table' ? 'The table is not a character, so its fall says nothing about minds.' : 'No move yet. All 34 pairs of minds are equally likely: 1/34 each.';
      const zero = new Float64Array(E.hyps.length);
      area(el.prior.cells, f.b); area(el.like.cells, zero); area(el.post.cells, zero);
      el.prior.foot.textContent = 'sum 1'; el.like.foot.textContent = el.post.foot.textContent = '';
      return;
    }
    const { rec } = f, dir = ACT[E.ACTIONS[f.a]];
    el.obs.replaceChildren('Observed: ', h('b', null, `${f.who} ${f.a === E.STAY ? 'stays' : 'goes ' + dir}`), f.ok || f.blocked ? '.' : ' (and slips). The audience judges the attempt.');
    el.prior.foot.textContent = 'sum 1';
    el.like.foot.textContent = 'P(move | mind)';
    const last = () => { el.post.foot.textContent = `÷ ${rec.evidence.toFixed(3)} → sum 1`; el.post.box.classList.remove('busy'); };
    area(el.prior.cells, rec.prior);
    if (!ms || reduceMotion) { area(el.like.cells, rec.like); area(el.post.cells, rec.post); return last(); }
    el.mind.style.setProperty('--t', ms / 4 + 'ms');
    const zero = new Float64Array(E.hyps.length);
    area(el.like.cells, zero); area(el.post.cells, zero); el.post.foot.textContent = '';
    await wait(ms * 0.12); if (!on()) return;
    area(el.like.cells, rec.like);
    await wait(ms * 0.32); if (!on()) return;
    area(el.post.cells, rec.joint);
    el.post.foot.textContent = `product, sum ${rec.evidence.toFixed(3)}`; el.post.box.classList.add('busy');
    await wait(ms * 0.32); if (!on()) return;
    area(el.post.cells, rec.post); last();
    await wait(ms * 0.24);
  }
  function selected() {
    if (picked) return picked;
    if (mode === 'planner') return truthHyp();
    const b = frames[cur].b; let m = E.hyps.findIndex(x => x.rho === 3);
    for (const x of E.hyps) if (b[x.i] > b[m] + 1e-9) m = x.i;
    return E.hyps[m];
  }
  function cellTip(e, hy) {
    const f = frames[cur], p = f.rec;
    tip.show(e.clientX, e.clientY, h('b', null, mindText(hy)), p ? h('span', null, `${small(p.prior[hy.i])} × ${small(p.like[hy.i])} ÷ ${p.evidence.toFixed(3)} = ${small(p.post[hy.i])}`) : h('span', null, `Probability ${small(f.b[hy.i])}`), h('span.dim', null, 'Click to look inside this mind.'));
  }
  /** One hypothesis in numbers: Q-values -> softmax -> likelihood -> posterior. */
  function drawMindDetail() {
    const f = frames[cur], hy = selected();
    $$('.sel', el.mind).forEach(c => c.classList.remove('sel'));
    for (const g of [el.prior, el.like, el.post]) g.cells[hy.i].classList.add('sel');
    E.hyps.forEach(x => { el.post.cells[x.i].tabIndex = x === hy ? 0 : -1; });
    const ties = picked || mode === 'planner' ? 1 : E.hyps.filter(x => f.b[x.i] > f.b[hy.i] - 1e-6).length;
    const s = f.rec ? f.s0 : f.s, who = f.rec ? f.who : f.next, q = model.Q(s, who, hy), p = E.softmax5(q, []), top = Math.max(...q);
    el.one.replaceChildren(
      h('h3', null, picked ? 'Inside this mind' : mode === 'planner' ? 'Inside the true mind' : ties > 1 ? `Inside one of ${ties} equally likely minds` : 'Inside the most likely mind'),
      h('p', null, mindText(hy)),
      h('div.q', { role: 'table', 'aria-label': 'Values and probabilities of the five actions' },
        h('div.q-head', { role: 'row' }, h('span', { role: 'columnheader' }, who === 'cheese' ? 'Cheese options' : 'Robot options'), h('span', { role: 'columnheader' }, 'Value Q'), h('span', { role: 'columnheader' }, 'softmax, β = 2')),
        ...E.ACTIONS.map((name, a) => h('div.q-row' + (f.rec && f.a === a ? '.taken' : ''), { role: 'row' },
          h('span', { role: 'cell' }, icon(ICONS[name]), ACT[name]),
          h('span', { role: 'cell' }, num(q[a], 1), a !== E.argmax(q) && h('small', null, ` (${num(q[a] - top, 1)})`)),
          h('span.pbar', { role: 'cell' }, h('i', { style: `width:${p[a] * 100}%;background:${hy.rational ? rowColor(hy.rho) : COLORS.muted}` }), h('em', null, small(p[a])))))),
      f.rec ? h('p.formula', null, h('span', null, small(f.rec.prior[hy.i]), h('small', null, 'before')), '×', h('span', null, small(f.rec.like[hy.i]), h('small', null, 'fit')), '÷', h('span', null, f.rec.evidence.toFixed(3), h('small', null, 'sum of all')), '=', h('span.res', null, small(f.rec.post[hy.i]), h('small', null, 'after'))) : '',
      picked ? h('button.chip', { type: 'button', onclick: () => { picked = null; drawMindDetail(); drawArrows(); el.post.cells[selected().i].focus({ preventScroll: true }); } }, mode === 'planner' ? 'Back to the true mind' : 'Back to the most likely mind') : '');
  }
  function drawArrows() {
    if (!showMind || !stage) return stage && stage.setArrows(null);
    const f = frames[cur], hy = selected(), a = E.cheeseOf(f.s), b = E.robotOf(f.s), t = E.tableOf(f.s);
    stage.setArrows(E.cells.map((_, c) => {
      const s = f.next === 'cheese' ? E.pack(c, b, t) : E.pack(a, c, t);
      if (!E.valid(s)) return null;
      const p = model.policy(s, f.next, hy), k = E.argmax(p);
      return { a: k, p: p[k] };
    }), f.next === 'cheese' ? '#a06d00' : hy.rational ? rowColor(hy.rho) : COLORS.muted);
  }

  const api = {
    model, el, COLORS, framesOf, reset, stop, describe, ALIGN,
    get start() { return frames[0].s; },
    load(list) { stop(); picked = null; frames = list; go(0); },
    play, go, get cur() { return cur; }, get frames() { return frames; }, get speed() { return speed; },
    peek(node) { stage.setState(node.s); drawSummary(E.summary(node.b), true); },
    unpeek() { stage.setState(frames[cur].s); drawSummary(frames[cur].sum); },
    async card(title, text, ms = 1500) { el.card.replaceChildren(h('b', null, title), text ? h('span', null, text) : ''); el.card.hidden = false; await wait(ms / speed); el.card.hidden = true; },
  };
  App.kitchen = api;
  App.startKitchen = async (root, status) => {
    build(root);
    frames = [frame0(E.pack(E.cell(4, 1), E.cell(6, 1), E.NO_TABLE))];
    stage.setState(frames[0].s);
    el.caption.textContent = 'The audience model solves its 31 minds. One moment.';
    await new Promise((ok, no) => {
      Solver.solve(model, ok, p => {
        status.hidden = p >= 1; status.textContent = `Scenes with a table: ${Math.round(p * 100)} % solved`;
        if (p >= 1) { el.table.disabled = false; el.table.title = 'Put a table in the kitchen. It blocks the cheese, but the robot can push it.'; }
      }).catch(e => { status.hidden = false; status.textContent = 'The solver stopped: ' + e.message; el.caption.textContent = 'The audience model did not start. Load the page again.'; no(e); });
    });
    setMode('you');
    addEventListener('keydown', e => {
      if (mode !== 'you' || !root.offsetParent || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest('input, [role=radio]')) return;
      const a = { ArrowRight: 0, ArrowLeft: 1, ArrowUp: 2, ArrowDown: 3 }[e.key] ?? (e.key === ' ' && !e.target.closest('button') ? E.STAY : null);
      if (a == null) return;
      e.preventDefault(); act(a);
    });
  };
})();

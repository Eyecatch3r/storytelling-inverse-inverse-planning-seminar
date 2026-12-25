/* Experiment 1 with you as the participant. */
'use strict';
App.buildExam = root => {
  const E = Engine, K = App.kitchen;
  // Mean share of matching answers in the paper (Figure 3, 98 people, 20 clips per condition).
  const PAPER = { help: [0.73, 0.06], hinder: [0.63, 0.29], indifferent: [0.73, 0.75] };
  const NAMES = { help: 'helping', hinder: 'hindering', indifferent: 'indifferent' }, MAKERS = ['the storyteller', 'the planner'];
  const mine = { help: [[0, 0], [0, 0]], hinder: [[0, 0], [0, 0]], indifferent: [[0, 0], [0, 0]] };
  let clip = null, answered = false, run = 0;
  const el = {};
  root.append(
    h('div.left', null, el.stage = h('div.stage', null, el.caption = h('p.caption'), h('div.stage-tools', null, h('button.ghost', { type: 'button', onclick: () => play() }, icon(ICONS.restart), 'Show it again')))),
    h('div.right.sheet', null,
      h('h2', null, 'You are the participant'),
      h('p', null, 'In Experiment 1, 98 people watched short kitchen clips. Watch one and answer the same question. Then see who made it.'),
      h('h3', null, 'The robot is …'),
      el.answers = h('div.answers', null, ...[['help', 'helping the cheese'], ['hinder', 'hindering the cheese'], ['indifferent', 'indifferent to the cheese'], ['unclear', 'unclear']].map(([k, l]) => { const b = h('button.second', { type: 'button', onclick: () => answer(k) }, l); b.dataset.k = k; return b; })),
      el.reveal = h('div.reveal', { hidden: true }),
      h('h3', null, 'Answers that match the intention'),
      el.table = h('div.score')));

  function makeClip() {
    const kind = ['help', 'hinder', 'indifferent'][(Math.random() * 3) | 0], naive = Math.random() < 0.5 ? 1 : 0, m = K.model;
    if (!naive) {
      let best = null;
      for (let i = 0; i < 40; i++) { const n = E.search(m, E.randomState(Math.random, m.hasTable && Math.random() < 0.7), kind, 10, 1); if (!best || n.score > best.score) best = n; }
      return { kind, naive, frames: K.framesOf(best) };
    }
    // Same recipe as the authors' regp.py: random minds, random scene, seven turns of the best action.
    const sign = { help: 1, hinder: -1, indifferent: 0 }[kind], minds = E.hyps.filter(x => x.rational && Math.sign(x.rho) === sign), hy = minds[(Math.random() * minds.length) | 0];
    const turns = []; let s = E.randomState(Math.random, m.hasTable && Math.random() < 0.7);
    let node = E.rootNode(s);
    for (let t = 0; t < 7; t++) {
      const ca = E.argmax(m.Q(s, 'cheese', hy)), ok = ca === E.STAY || Math.random() < E.P_OK, mid = ok ? E.cheeseStep(s, ca) : s, ra = E.argmax(m.Q(mid, 'robot', hy));
      s = E.robotStep(mid, ra);
      node = { s, parent: node, turn: { ca, ok, ra }, depth: t + 1 }; turns.push(node);
    }
    return { kind, naive, frames: K.framesOf(node), hy };
  }
  async function play() {
    const my = ++run, st = App.stage;
    st.setSpots(); st.setArrows(null); st.ghost();
    st.setState(clip.frames[0].s);
    el.caption.textContent = 'Watch the robot.';
    await wait(700);
    for (const f of clip.frames.slice(1)) { if (my !== run) return; await st.animate(f, 380); await wait(90); }
    if (my === run) el.caption.textContent = answered ? 'End of the clip.' : 'End of the clip. What did the robot do?';
  }
  function next() { clip = makeClip(); answered = false; el.reveal.hidden = true; $$('button', el.answers).forEach(b => { b.disabled = false; b.className = 'second'; }); play(); }
  function answer(k) {
    if (answered) return;
    answered = true;
    const hit = k === clip.kind, cell = mine[clip.kind][clip.naive];
    cell[0] += hit; cell[1]++;
    $$('button', el.answers).forEach(b => { b.disabled = true; if (b.dataset.k === clip.kind) b.classList.add('right-answer'); else if (b.dataset.k === k) b.classList.add('wrong-answer'); });
    const p = clip.frames.at(-1).sum.align[clip.kind];
    el.reveal.hidden = false;
    el.reveal.replaceChildren(
      h('p', null, h('b', null, hit ? 'Your answer matches. ' : 'Your answer does not match. '), `The clip had to show “${NAMES[clip.kind]}”. ${clip.naive ? 'The planner made it: both characters did what was best for them.' : 'The storyteller made it: each move was chosen for its effect on you.'}`),
      h('p', null, `At the end, the audience model gave “${NAMES[clip.kind]}” ${pct(p)}. In the paper, ${Math.round(PAPER[clip.kind][clip.naive] * 100)} % of the answers matched for clips of this type.`),
      h('button.primary', { type: 'button', onclick: next }, icon(ICONS.right), 'Next clip'));
    score();
  }
  function score() {
    el.table.replaceChildren(h('div.score-row.head', null, h('span'), h('span', null, 'Paper'), h('span', null, 'You')),
      ...Object.keys(PAPER).flatMap(k => [0, 1].map(n => {
        const [a, b] = mine[k][n], p = PAPER[k][n];
        return h('div.score-row', null, h('span', null, `${NAMES[k]}, ${MAKERS[n]}`),
          h('span.sbar', null, h('i' + (n ? '.soft' : ''), { style: `width:${p * 100}%;background:${COLORS[k]}` }), h('em', null, Math.round(p * 100) + ' %')),
          h('span', null, b ? `${a} of ${b}` : '–'));
      })));
  }
  score();
  return { enter() { K.stop(); App.stage.mount(el.stage); App.stage.setSpots(); App.stage.setArrows(null); if (!clip) next(); else play(); }, leave() { run++; } };
};

/* Borges, "The Garden of Forking Paths", read as inverse inverse planning.
   All probabilities on this page are dummy values, set by hand. */
'use strict';
App.buildSpy = root => {
  const MINDS = [['flee', 'He flees from Madden', '#2f5fd0'], ['contact', 'Albert is his contact', '#c08a00'], ['family', 'He asks about his ancestor', '#7a3bb8'], ['message', 'The deed itself is a message', '#c8452f']];
  const PRIOR = [0.4, 0.25, 0.25, 0.1];
  const BEATS = [
    ['Madden comes', 'Captain Madden closes in on the spy Yu Tsun. Yu Tsun knows the name of a town, and he must flee.', [0.9, 0.5, 0.4, 0.4], 'M4 21V9l8-6 8 6v12M10 21v-7h4v7'],
    ['The phone book', 'He looks in the phone book. It gives him the one person who can pass on the news.', [0.15, 0.9, 0.2, 0.35], 'M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM9 8h6M9 12h6'],
    ['The train', 'He takes a train to a village. Madden runs along the platform, too late.', [0.7, 0.6, 0.5, 0.6], 'M6 4h12v12H6zM6 11h12M8 20l2-4M16 20l-2-4M9 7.500h6'],
    ['The garden', 'Stephen Albert talks with him for an hour about the book and the labyrinth of Ts’ui Pên, his ancestor.', [0.05, 0.08, 0.95, 0.1], 'M12 21v-8M12 13c-5 0-7-3-7-7 4 0 7 2 7 7zM12 13c5 0 7-3 7-7-4 0-7 2-7 7z'],
    ['The shot', 'Yu Tsun calls himself a friend. Then he shoots Albert.', [0.15, 0.1, 0.01, 0.6], 'M3 8h15v4h-7l-2 6H5l1.500-6H3zM21 6v8'],
    ['The newspaper', 'The Chief in Berlin reads about the murder. The next night, the town called Albert is bombed.', [0.01, 0.01, 0.01, 0.95], 'M4 5h13v14H6a2 2 0 01-2-2zM17 9h3v8a2 2 0 01-2 2M7 9h7M7 13h7'],
  ];
  const TOWNS = [['Albert', '#c8452f'], ['Corbie', '#2f5fd0'], ['Miraumont', '#c08a00'], ['No message', '#7f8c87']], TOWN_PRIOR = [0.15, 0.15, 0.15, 0.55];
  const DEEDS = [
    ['Call the name aloud', 'Nobody in Berlin can hear him.', null, 'low'],
    ['Write a letter', 'Madden finds the letter. Berlin gets nothing.', null, 'arrest'],
    ['Shoot a man called Corbie', 'The newspaper prints the name “Corbie”. The Chief bombs the wrong town.', [0.01, 0.9, 0.01, 0.02], 'death'],
    ['Shoot Stephen Albert', 'The newspaper prints the name “Albert”. A spy kills a stranger: why? The name is the only explanation.', [0.9, 0.01, 0.01, 0.02], 'death'],
  ];
  const COST = { low: 'Cost for Yu Tsun: small', arrest: 'Cost for Yu Tsun: arrest', death: 'Cost for Yu Tsun: he kills a man and must hang' };
  const bayes = (p, l) => { const j = p.map((x, i) => x * l[i]), z = j.reduce((a, b) => a + b); return j.map(x => x / z); };
  const hist = [PRIOR]; for (const b of BEATS) hist.push(bayes(hist.at(-1), b[2]));
  const X = i => i ? (i - 0.5) / BEATS.length * 600 : 0;
  let at = 0, deed = null;
  const el = {};
  const bars = (names, p) => h('div.hbars', null, ...names.map(([n, c], i) => h('div', null, h('span', null, n), h('span.sbar', null, h('i', { style: `width:${p[i] * 100}%;background:${c}` })), h('em', null, pct(p[i])))));
  const update = (box, names, p) => { if (!box.firstChild) return box.append(bars(names, p)); $$('.sbar i', box).forEach((x, i) => { x.style.width = p[i] * 100 + '%'; }); $$('em', box).forEach((x, i) => { x.textContent = pct(p[i]); }); };

  root.append(
    h('div.spy-head', null, h('h2', null, 'A murder as inverse inverse planning'),
      h('p', null, 'In “The Garden of Forking Paths” by Borges, the spy Yu Tsun chooses an act only for its effect on one observer. Borges does the same with you. The probabilities on this page are dummy values, set by hand.')),
    h('section.spy-reader', null,
      h('h3', null, 'You, the reader: why does Yu Tsun visit Albert?'),
      el.path = h('div.path', null, ...BEATS.map((b, i) => h('button.beat', { type: 'button', onclick: () => { at = i + 1; draw(); } }, icon(b[3]), h('span', null, b[0])))),
      h('div.spy-cols', null,
        h('div', null, el.text = h('p.beat-text', { 'aria-live': 'polite' }),
          h('div.row', null, el.back = h('button.second', { type: 'button', onclick: () => { at--; draw(); } }, icon(ICONS.left), 'Back'), el.next = h('button.primary', { type: 'button', onclick: () => { at++; draw(); } }, 'Next event', icon(ICONS.right)))),
        el.reader = h('div')),
      h('figure', null, h('figcaption', null, 'The same four beliefs over time. Each event adds its part.'), el.river = river())),
    h('section.spy-chief', null,
      h('h3', null, 'The Chief in Berlin: which town must be bombed?'),
      h('p', null, 'The Chief sees only newspapers. Choose an act for Yu Tsun and look at the belief of the Chief.'),
      h('div.spy-cols', null,
        h('div.deeds', { role: 'radiogroup', 'aria-label': 'Acts of Yu Tsun' }, ...DEEDS.map((d, i) => h('button.deed', { type: 'button', role: 'radio', 'aria-checked': 'false', tabIndex: i ? -1 : 0, onclick: () => { deed = i; draw(); } }, d[0]))),
        h('div', null, el.chief = h('div'), el.verdict = h('p.beat-text')))));

  /** Stream chart. Event i stands below its icon, at the middle of column i. */
  function river() {
    const at = [...hist.map((_, i) => [X(i), i]), [600, BEATS.length]]; let base = hist.map(() => 0);
    const curve = pts => pts.slice(1).map(([x, y], i) => { const [a, b] = pts[i], mx = (a + x) / 2; return `C${mx} ${b} ${mx} ${y} ${x} ${y}`; }).join('');
    const layers = MINDS.map(([, , c], m) => {
      const top = base.map((b, i) => b + hist[i][m]), up = at.map(([x, i]) => [x, 130 * (1 - top[i])]), dn = at.map(([x, i]) => [x, 130 * (1 - base[i])]).reverse();
      base = top;
      return svg('path', { d: `M${up[0]}${curve(up)}L${dn[0]}${curve(dn)}Z`, fill: c, stroke: '#fff', 'stroke-width': 1.5 });
    });
    return svg('svg', { viewBox: '0 0 600 130', class: 'river', role: 'img', 'aria-label': 'Belief of the reader over the story', preserveAspectRatio: 'none' }, ...layers, el.veil = svg('rect', { x: 0, y: 0, width: 601, height: 130, class: 'veil' }));
  }
  function draw() {
    $$('.beat', el.path).forEach((b, i) => { b.classList.toggle('past', i < at); b.classList.toggle('now', i === at - 1); });
    el.text.textContent = at ? BEATS[at - 1][1] : 'The story starts with a confession. You know that Yu Tsun is a spy, but you do not know his plan.';
    el.back.disabled = at === 0; el.next.disabled = at === BEATS.length;
    update(el.reader, MINDS.map(m => [m[1], m[2]]), hist[at]);
    // The veil hides the future. The reader does not know it yet.
    el.veil.style.transform = `translateX(${at === BEATS.length ? 600 : X(at)}px)`;
    $$('.deed', root).forEach((b, i) => { b.setAttribute('aria-checked', String(i === deed)); b.tabIndex = i === (deed || 0) ? 0 : -1; });
    const d = deed == null ? null : DEEDS[deed];
    update(el.chief, TOWNS, d && d[2] ? bayes(TOWN_PRIOR, d[2]) : TOWN_PRIOR);
    el.verdict.textContent = d ? `${d[1]} ${COST[d[3]]}.` : 'Before the news, the Chief knows nothing.';
  }
  arrowKeys($('.deeds', root));
  draw();
  return { enter() {}, leave() {} };
};

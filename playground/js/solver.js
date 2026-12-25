/* Solves all minds with value iteration in Web Workers. The result stays in IndexedDB for the next visit. */
'use strict';
const Solver = (() => {
  const E = Engine, KEY = 'minds-v1';
  const keyOf = m => m.goal != null ? 'a|' + m.goal : E.robotKey(m);

  const db = mode => new Promise((ok, no) => {
    const r = indexedDB.open('kitchen-playground', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('s');
    r.onerror = () => no(r.error);
    r.onsuccess = () => ok(r.result.transaction('s', mode).objectStore('s'));
  });
  const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

  function pool(size) {
    const body = `(${engineFactory})(self);
      const slices = {}, cheese = {};
      onmessage = ({ data: { id, slice, task, after } }) => {
        const E = self.Engine, sl = slices[slice] || (slices[slice] = slice === 0 ? E.makeSlice(E.NO_TABLE, E.NT) : E.makeSlice(0, E.N));
        if (after) cheese[slice + '|' + task.ag] = after;
        const out = task.goal != null ? E.solveCheese(sl, task.goal) : E.solveRobot(sl, cheese[slice + '|' + task.ag], task);
        postMessage({ id, out }, [out.buffer]);
      };`;
    const url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
    const queue = [], idle = [], waiting = new Map();
    let n = 0;
    const next = () => { while (idle.length && queue.length) { const w = idle.pop(), j = queue.shift(); waiting.set(j.msg.id, { j, w }); w.postMessage(j.msg); } };
    const all = Array.from({ length: size }, () => {
      const w = new Worker(url);
      w.onmessage = ({ data }) => { const { j } = waiting.get(data.id); waiting.delete(data.id); idle.push(w); j.ok(data.out); next(); };
      w.onerror = e => { for (const { j } of waiting.values()) j.no(new Error(e.message)); };
      idle.push(w);
      return w;
    });
    return { run: msg => new Promise((ok, no) => { queue.push({ msg: { ...msg, id: n++ }, ok, no }); next(); }), end: () => { all.forEach(w => w.terminate()); URL.revokeObjectURL(url); } };
  }

  /** Fills the model. onReady runs when the kitchen without a table works, which takes about half a second. */
  async function solve(model, onReady, onProgress) {
    try {
      const saved = await done((await db('readonly')).get(KEY));
      if (saved) { for (const [k, a, b] of saved) { model.set(k, 0, a); model.set(k, 1, b); } model.hasTable = true; onReady(); onProgress(1); return; }
    } catch { /* no cache in this browser: solve again */ }
    const p = pool(Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)));
    const minds = [{ goal: E.PINK }, { goal: E.GREEN }], total = minds.length + E.robotMinds.length;
    for (const slice of [0, 1]) {
      let count = 0;
      const store = (task, out) => { model.set(keyOf(task), slice, out); count++; if (slice) onProgress(count / total); };
      const after = {};
      await Promise.all(minds.map(async t => store(t, after[t.goal] = await p.run({ slice, task: t }))));
      await Promise.all(E.robotMinds.map(async t => store(t, await p.run({ slice, task: t, after: after[t.ag] }))));
      if (slice === 0) onReady();
    }
    model.hasTable = true;
    p.end();
    onProgress(1);
    try { await done((await db('readwrite')).put([...model.minds].map(([k, [a, b]]) => [k, a, b]), KEY)); } catch { /* the cache is optional */ }
  }
  return { solve };
})();

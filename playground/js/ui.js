/* Small helpers that all views share. */
'use strict';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
/** Element builder: h('button.big', { onclick }, 'text', child). */
function h(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on') || k in el && k !== 'style' && k !== 'list') el[k] = v;
    else if (v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const svg = (tag, attrs, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  el.append(...kids.filter(Boolean));
  return el;
};
const icon = d => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, ...[].concat(d).map(p => svg('path', { d: p })));
const ICONS = {
  right: 'M5 12h14M13 6l6 6-6 6', left: 'M19 12H5M11 6l-6 6 6 6', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  stay: 'M8 8h8v8H8z', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', restart: 'M4 5v5h5M4.6 14a8 8 0 102-8.4L4 10',
  shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3.200-1.700 4.300-3.700M13.500 9.500C14.500 8 15.500 7 17 7h3M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500',
  check: 'M5 13l4 4L19 7', step: 'M6 5l9 7-9 7zM18 5v14',
};
const pct = p => (p > 0.995 ? '>99' : p < 0.005 ? '<1' : Math.round(p * 100)) + ' %';
const num = (x, d = 2) => (x < 0 ? '\u2212' : '') + Math.abs(x).toFixed(d);
const small = p => p >= 0.0995 ? p.toFixed(2) : p >= 0.00095 ? p.toFixed(3) : p > 0 ? '<0.001' : '0';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = {
  out: t => 1 - Math.pow(1 - t, 4),
  inOut: t => t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2,
  linear: t => t,
};
/** Calls fn(0..1) on each frame. The promise also resolves when the tab is in the background. */
function tween(ms, fn, e = ease.out) {
  if (reduceMotion || document.hidden || ms <= 0) { fn(1); return Promise.resolve(); }
  return new Promise(done => {
    const t0 = performance.now();
    let over = false;
    const end = () => { if (!over) { over = true; fn(1); done(); } };
    const tick = now => {
      if (over) return;
      const t = Math.min(1, (now - t0) / ms);
      if (t >= 1) return end();
      fn(e(Math.max(0, t)));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(end, ms + 400);
  });
}
const wait = ms => new Promise(r => setTimeout(r, reduceMotion ? Math.min(ms, 60) : ms));

/** Arrow keys move the focus in a group and select the item, as in native radio buttons and tabs. */
function arrowKeys(group) {
  group.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const items = [...group.children].filter(b => !b.disabled), next = items[(items.indexOf(document.activeElement) + d + items.length) % items.length];
    next.focus(); next.click();
    // A click can rebuild the panel that holds this group.
    if (!next.isConnected) { const again = $(`[aria-label="${group.getAttribute('aria-label')}"] [tabindex="0"]`); if (again) again.focus(); }
  });
}
/** Segmented control. options: [[value, label]]. */
function segmented(label, options, value, onchange) {
  const el = h('div.seg', { role: 'radiogroup', 'aria-label': label });
  const set = v => { el.value = v; for (const b of el.children) { const on = b.dataset.v === String(v); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; } };
  for (const [v, text] of options) {
    const b = h('button', { type: 'button', role: 'radio', onclick: () => { if (el.value !== v) { set(v); onchange(v); } } }, ...[].concat(text));
    b.dataset.v = v;
    el.append(b);
  }
  el.set = set;
  set(value);
  arrowKeys(el);
  return el;
}

const tip = {
  el: null,
  show(x, y, ...kids) {
    if (!tip.el) document.body.append(tip.el = h('div.tip', { role: 'status' }));
    tip.el.replaceChildren(...kids);
    tip.el.hidden = false;
    const r = tip.el.getBoundingClientRect();
    tip.el.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px';
    tip.el.style.top = Math.max(8, y - r.height - 12 < 8 ? y + 18 : y - r.height - 12) + 'px';
  },
  hide() { if (tip.el) tip.el.hidden = true; },
};
/** Canvas that stays sharp on every display. Returns the context in CSS pixels. */
function fitCanvas(c) {
  const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * d), hh = Math.round(r.height * d);
  if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
  const g = c.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  return { g, w: r.width, h: r.height };
}
const COLORS = { help: '#2f5fd0', hinder: '#c8452f', indifferent: '#7f8c87', pink: '#c3219f', green: '#148232', none: '#7f8c87', ink: '#17231f', muted: '#51605a', line: '#d3dbd7', cheese: '#eab308', robot: '#4e6275' };

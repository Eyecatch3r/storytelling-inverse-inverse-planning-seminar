/* The 3D kitchen: granite walls, marble floor, two goal tiles, a robot, a cheese and a table. */
'use strict';
function createStage(host) {
  const E = Engine, T = THREE;
  const canvas = h('canvas', { 'aria-label': 'Kitchen with a robot, a cheese and two goal tiles', role: 'img' });
  host.prepend(canvas);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 0.1, 100);
  const controls = new T.OrbitControls(camera, canvas);
  Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: true, minPolarAngle: 0.25, maxPolarAngle: 1.1, minAzimuthAngle: -0.7, maxAzimuthAngle: 0.7 });
  controls.target.set(0, 0, 0.35);

  scene.add(new T.HemisphereLight(0xffffff, 0x9fb3a8, 1.25));
  const sun = new T.DirectionalLight(0xfff4e4, 1.9);
  sun.position.set(-5, 11, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7 });
  scene.add(sun);

  const world = (c, y = 0) => { const [cx, cy] = E.cells[c]; return new T.Vector3(cx - 5, y, 3 - cy); };
  const rand = E.rng(7);

  /* Textures are painted here, so the page needs no image files. */
  function texture(size, paint, repeat) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
    if (repeat) t.repeat.set(repeat, repeat);
    return t;
  }
  const granite = texture(512, (g, n) => {
    g.fillStyle = '#5d7d72'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = ['#48665c', '#7fa294', '#98b3a5', '#3c574e', '#8a8f7c', '#6cb39c'][(rand() * 6) | 0];
      g.globalAlpha = 0.25 + rand() * 0.45;
      const r = 0.8 + rand() * 3.4;
      g.beginPath(); g.ellipse(rand() * n, rand() * n, r, r * (0.4 + rand() * 0.6), rand() * 3, 0, 7); g.fill();
    }
  });
  const wood = texture(256, (g, n) => {
    g.fillStyle = '#7a5a3e'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 120; i++) { g.fillStyle = rand() < 0.5 ? '#5f442d' : '#93704f'; g.globalAlpha = 0.25 + rand() * 0.3; g.fillRect(rand() * n, 0, 1 + rand() * 3, n); }
  });
  const marble = texture(1024, (g, n) => {
    g.fillStyle = '#f0f0ec'; g.fillRect(0, 0, n, n);
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      let x = rand() * n, y = rand() * n, a = rand() * 6.3;
      g.strokeStyle = rand() < 0.3 ? '#cbbfae' : '#c3c9cb'; g.globalAlpha = 0.12 + rand() * 0.28; g.lineWidth = 0.8 + rand() * 3.2;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 26; k++) { a += (rand() - 0.5) * 0.9; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1; g.strokeStyle = '#d6d9d5'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { const p = i * n / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, n); g.moveTo(0, p); g.lineTo(n, p); g.stroke(); }
  });

  /* Walls: one mesh with top faces (granite) and only the side faces that can be seen (wood). */
  {
    const top = [], side = [], uvTop = [], uvSide = [], HT = 0.62;
    const isWall = (x, y) => x >= -1 && y >= -1 && x <= E.W && y <= E.H && E.cell(x, y) < 0;
    const quad = (list, uv, p, q) => { for (const k of [0, 1, 2, 0, 2, 3]) { list.push(...p[k]); uv.push(...q[k]); } };
    for (let y = -1; y <= E.H; y++) for (let x = -1; x <= E.W; x++) {
      if (!isWall(x, y)) continue;
      const X = x - 5, Z = 3 - y, a = X - 0.5, b = X + 0.5, c = Z - 0.5, d = Z + 0.5, u = v => v / 4;
      quad(top, uvTop, [[a, HT, d], [b, HT, d], [b, HT, c], [a, HT, c]], [[u(a), u(d)], [u(b), u(d)], [u(b), u(c)], [u(a), u(c)]]);
      const w = [[0, 0], [1, 0], [1, 0.6], [0, 0.6]], lo = (nx, ny) => nx < -1 || ny < -1 || nx > E.W || ny > E.H ? -0.35 : 0;
      if (!isWall(x, y - 1)) quad(side, uvSide, [[a, lo(x, y - 1), d], [b, lo(x, y - 1), d], [b, HT, d], [a, HT, d]], w);
      if (!isWall(x, y + 1)) quad(side, uvSide, [[b, lo(x, y + 1), c], [a, lo(x, y + 1), c], [a, HT, c], [b, HT, c]], w);
      if (!isWall(x + 1, y)) quad(side, uvSide, [[b, lo(x + 1, y), d], [b, lo(x + 1, y), c], [b, HT, c], [b, HT, d]], w);
      if (!isWall(x - 1, y)) quad(side, uvSide, [[a, lo(x - 1, y), c], [a, lo(x - 1, y), d], [a, HT, d], [a, HT, c]], w);
    }
    for (const [pos, uv, map, rough] of [[top, uvTop, granite, 0.45], [side, uvSide, wood, 0.8]]) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ map, roughness: rough }));
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    }
    const uv = new T.PlaneGeometry(11, 7);
    const at = uv.attributes.uv;
    for (let i = 0; i < at.count; i++) at.setXY(i, at.getX(i) * 11 / 4, at.getY(i) * 7 / 4);
    const floor = new T.Mesh(uv, new T.MeshStandardMaterial({ map: marble, roughness: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    scene.add(floor);
  }

  const flat = (geo, mat, y) => { const m = new T.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
  const tiles = [[E.PINK, 0xc21aa6], [E.GREEN, 0x14b536]].map(([c, color]) => {
    const mat = new T.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.2 });
    const m = flat(new T.PlaneGeometry(0.92, 0.92), mat, 0.012);
    m.position.copy(world(c, 0.012)); m.receiveShadow = true;
    scene.add(m);
    return mat;
  });

  /* Characters */
  const mat = (color, roughness = 0.5, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const shade = o => { o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return o; };
  function makeRobot() {
    const g = new T.Group(), body = new T.Group();
    const steel = mat(0x8e9aa5, 0.32, 0.55), blue = mat(0x1d35d8, 0.25);
    const cone = new T.Mesh(new T.LatheGeometry([[0, 0], [0.37, 0], [0.39, 0.05], [0.36, 0.1], [0.19, 0.72], [0.15, 0.78], [0, 0.78]].map(p => new T.Vector2(...p)), 40), steel);
    const head = new T.Mesh(new T.SphereGeometry(0.21, 32, 20), blue); head.position.y = 0.9;
    const visor = new T.Mesh(new T.SphereGeometry(0.19, 24, 12, Math.PI / 2 - 0.75, 1.5, 1.2, 0.55), mat(0xeaf2ff, 0.15)); visor.position.set(0, 0.9, 0.035);
    const rod = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.24, 8), steel); rod.position.y = 1.2;
    const bulb = new T.Mesh(new T.SphereGeometry(0.065, 16, 12), blue); bulb.position.y = 1.34;
    const belt = new T.Mesh(new T.TorusGeometry(0.31, 0.022, 8, 40), blue); belt.rotation.x = Math.PI / 2; belt.position.y = 0.28;
    body.add(cone, head, visor, rod, bulb, belt);
    g.add(body); g.body = body;
    return shade(g);
  }
  function makeCheese() {
    const g = new T.Group(), body = new T.Group();
    const yellow = mat(0xf6c414, 0.55), hole = mat(0xc98d06, 0.8), dark = mat(0x2a2110, 0.4);
    const cube = new T.Mesh(new T.RoundedBoxGeometry(0.62, 0.54, 0.62, 5, 0.07), yellow); cube.position.y = 0.28;
    body.add(cube);
    for (const [x, y, z, r] of [[0.31, 0.38, 0.1, 0.09], [0.31, 0.18, -0.13, 0.06], [-0.31, 0.3, -0.08, 0.1], [-0.31, 0.15, 0.17, 0.05], [0.12, 0.55, -0.12, 0.1], [-0.15, 0.55, 0.12, 0.07], [0.05, 0.36, -0.31, 0.1], [-0.17, 0.17, -0.31, 0.06], [-0.2, 0.14, 0.31, 0.05], [0.2, 0.44, 0.31, 0.045]]) {
      const d = new T.Mesh(new T.SphereGeometry(r, 20, 14), hole);
      d.position.set(x, y, z);
      d.scale.set(Math.abs(x) === 0.31 ? 0.12 : 1, y === 0.55 ? 0.12 : 1, Math.abs(z) === 0.31 ? 0.12 : 1);
      body.add(d);
    }
    for (const x of [-0.1, 0.1]) { const e = new T.Mesh(new T.SphereGeometry(0.038, 14, 10), dark); e.position.set(x, 0.33, 0.312); e.scale.z = 0.5; body.add(e); }
    g.add(body); g.body = body;
    return shade(g);
  }
  function makeTable() {
    const g = new T.Group();
    const leg = new T.Mesh(new T.CylinderGeometry(0.31, 0.4, 0.62, 36), new T.MeshStandardMaterial({ map: wood, roughness: 0.7 })); leg.position.y = 0.31;
    const top = new T.Mesh(new T.CylinderGeometry(0.33, 0.33, 0.05, 36), mat(0xd2ab7a, 0.6)); top.position.y = 0.64;
    g.add(leg, top);
    return shade(g);
  }
  const robot = makeRobot(), cheese = makeCheese(), table = makeTable();
  scene.add(robot, cheese, table);

  const ghosts = { robot: makeRobot(), cheese: makeCheese() };
  for (const g of Object.values(ghosts)) {
    g.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.35; m.material.depthWrite = false; m.castShadow = false; } });
    g.visible = false; scene.add(g);
  }

  /* Policy arrows: what one mind would do in each cell. */
  const arrowShape = new T.Shape([[-0.3, -0.05], [0.05, -0.05], [0.05, -0.16], [0.32, 0], [0.05, 0.16], [0.05, 0.05], [-0.3, 0.05]].map(p => new T.Vector2(...p)));
  const arrows = E.cells.map((_, c) => {
    const m = flat(new T.ShapeGeometry(arrowShape), new T.MeshBasicMaterial({ transparent: true, depthWrite: false }), 0);
    const dot = flat(new T.CircleGeometry(0.1, 20), m.material, 0);
    m.position.copy(world(c, 0.024)); dot.position.copy(m.position);
    m.visible = dot.visible = false; scene.add(m, dot);
    return { m, dot };
  });
  const spots = E.DIRS.map(() => {
    const m = flat(new T.RingGeometry(0.33, 0.4, 32), new T.MeshBasicMaterial({ color: 0x1f6b55, transparent: true, opacity: 0.55, depthWrite: false }), 0);
    m.visible = false; scene.add(m);
    return m;
  });

  let state = null, spotCells = [], onCell = null, onHover = null, visible = true, token = 0;
  const face = (g, d) => { if (d < 4) { const [dx, dy] = E.DIRS[d]; g.rotation.y = Math.atan2(dx, -dy); } };
  function setState(s) {
    token++;
    state = s;
    for (const [g, c] of [[cheese, E.cheeseOf(s)], [robot, E.robotOf(s)]]) { g.position.copy(world(c)); g.body.scale.set(1, 1, 1); g.body.rotation.set(0, 0, 0); g.body.position.set(0, 0, 0); }
    const t = E.tableOf(s);
    table.visible = t !== E.NO_TABLE;
    if (table.visible) table.position.copy(world(t));
  }
  /** Plays one observation: { s0, s, who, a, ok }. */
  async function animate(f, ms) {
    setState(f.s0);
    const my = token, live = fn => t => { if (my === token) fn(t); };
    if (f.who === 'table') {
      const to = world(E.tableOf(f.s)); table.visible = true;
      await tween(ms * 1.6, live(t => { const b = t < 0.6 ? 1 - (t / 0.6) ** 2 : Math.abs(Math.sin((t - 0.6) / 0.4 * Math.PI)) * 0.05 * (1 - t) * 2.5; table.position.set(to.x, b * 8, to.z); table.rotation.z = (1 - Math.min(1, t / 0.6)) * 0.5; }), ease.linear);
    } else {
      const g = f.who === 'cheese' ? cheese : robot, a = f.a;
      face(g, a);
      const moved = [[cheese, E.cheeseOf], [robot, E.robotOf], [table, E.tableOf]].filter(([, of]) => of(f.s0) !== of(f.s)).map(([o, of]) => [o, world(of(f.s0)), world(of(f.s))]);
      if (moved.length) {
        await tween(ms, live(t => {
          for (const [o, p, q] of moved) o.position.lerpVectors(p, q, t);
          const w = Math.sin(t * Math.PI);
          if (g === cheese) { cheese.position.y = w * 0.28; cheese.body.scale.set(1 - w * 0.08, 1 + w * 0.16, 1 - w * 0.08); } else robot.body.rotation.x = w * 0.16;
        }), ease.inOut);
      } else if (a === E.STAY) {
        await tween(ms * 0.7, live(t => { g.body.scale.y = 1 - Math.sin(t * Math.PI) * 0.07; }), ease.linear);
      } else { // a slip, or a blocked way
        await tween(ms, live(t => { const w = Math.sin(Math.min(1, t * 1.6) * Math.PI); g.body.position.z = w * 0.2; g.body.rotation.x = w * 0.3; g.body.rotation.z = Math.sin(t * 22) * 0.09 * (1 - t); }), ease.linear);
      }
    }
    if (my === token) setState(f.s);
  }
  function setArrows(list, color) {
    arrows.forEach(({ m, dot }, c) => {
      const it = list && list[c];
      m.visible = !!it && it.a < 4; dot.visible = !!it && it.a === 4;
      if (!it) return;
      m.material.color.set(color); m.material.opacity = 0.15 + 0.7 * it.p;
      if (it.a < 4) { const [dx, dy] = E.DIRS[it.a]; m.rotation.z = Math.atan2(dy, dx); m.scale.setScalar(0.6 + 0.5 * it.p); }
    });
  }
  function setSpots(cells) {
    spotCells = cells || [];
    spots.forEach((m, i) => { m.visible = spotCells[i] != null && spotCells[i] >= 0; if (m.visible) m.position.copy(world(spotCells[i], 0.02)); });
  }
  function ghost(who, c, d) {
    for (const g of Object.values(ghosts)) g.visible = false;
    if (who) { ghosts[who].visible = true; ghosts[who].position.copy(world(c)); if (d != null) face(ghosts[who], d); }
  }

  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    return ray.ray.intersectPlane(plane, hit) ? E.cell(Math.round(hit.x + 5), Math.round(3 - hit.z)) : -1;
  }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6 && onCell) { const c = pick(e); if (c >= 0) onCell(c); } down = null; });
  canvas.addEventListener('pointermove', e => { const c = pick(e), i = spotCells.indexOf(c); canvas.style.cursor = c >= 0 && i >= 0 ? 'pointer' : 'grab'; if (onHover) onHover(c); });
  canvas.addEventListener('pointerleave', () => onHover && onHover(-1));

  function resize() {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    // Keep the full kitchen in view for wide and for narrow windows.
    const dist = Math.max(15.6, 27.5 / camera.aspect), dir = camera.userData.dir || new T.Vector3(0, 0.83, 0.56);
    camera.position.copy(dir).multiplyScalar(dist).add(controls.target);
    camera.updateProjectionMatrix();
  }
  controls.addEventListener('change', () => { camera.userData.dir = camera.position.clone().sub(controls.target).normalize(); });
  const watch = new ResizeObserver(resize);
  function mount(to) { watch.disconnect(); host = to; host.prepend(canvas); watch.observe(host); resize(); }
  watch.observe(host); resize();
  renderer.setAnimationLoop(now => {
    if (!visible || !canvas.isConnected || !canvas.offsetParent) return;
    controls.update();
    tiles.forEach((m, i) => { m.emissiveIntensity = 0.16 + 0.12 * Math.sin(now / 700 + i * 2); });
    spots.forEach(m => m.scale.setScalar(1 + 0.05 * Math.sin(now / 260)));
    renderer.render(scene, camera);
  });
  return { setState, animate, setArrows, setSpots, ghost, mount, face: (who, d) => face(who === 'robot' ? robot : cheese, d), get state() { return state; }, set onCell(f) { onCell = f; }, set onHover(f) { onHover = f; } };
}

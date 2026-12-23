// Draft maps for the test lab. Not part of the real game: lab/build.mjs puts them in a copy of index.html.
// A draft gets `k`, the game's own building blocks (see labKit in build.mjs). Hitboxes come from k.solid(), k.ramp() and k.layout(); the rest is looks.
// To add a draft: add an entry to LabMaps with name, indoor, build(k), and if it uses k.layout(): cover (see COVER in index.html) and portals (see PORTALS).
'use strict';
const LabMaps = (() => {
  const PI = Math.PI;
  // ---------- small model kit: every part stands on y unless said otherwise ----------
  const bx = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
  const cy = (top, bottom, h, n, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(top, bottom, h, n).translate(x, y + h / 2, z);
  const ball = (r, x, y, z, detail = 1) => new THREE.IcosahedronGeometry(r, detail).translate(x, y, z);
  const face = (w, h, x, y, z, ry = 0) => new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z); // looks at +z, turned by ry
  const flat = (w, d, x, y, z) => new THREE.PlaneGeometry(w, d).rotateX(-PI / 2).translate(x, y, z);
  const disc = (r, n, x, y, z) => new THREE.CircleGeometry(r, n).rotateX(-PI / 2).translate(x, y, z);
  function beam(a, b, t) { // square bar from a to b
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.BoxGeometry(t, d.length(), t);
    return g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  // collects parts and turns them into one lit and one glowing mesh
  function stage(k) {
    const lit = [], glow = [];
    const put = (list, parts, x, y, z, ry) => { const matrix = new THREE.Matrix4().makeRotationY(ry || 0).setPosition(x || 0, y || 0, z || 0); for (const [geo, color] of parts) list.push({geo, color, matrix}); };
    return {
      put(m, x, y, z, ry) { put(lit, m.lit || [], x, y, z, ry); put(glow, m.glow || [], x, y, z, ry); },
      // all ramps in the map: a wedge with a stripe on both edges
      ramps(color, edge, glows) {
        for (const r of k.ramps) {
          const L = Math.abs(r.a1 - r.a0), W = r.c1 - r.c0, up = r.a1 > r.a0, mid = (r.c0 + r.c1) / 2, tilt = Math.atan2(r.h, L), len = Math.hypot(L, r.h);
          const sh = new THREE.Shape([[0, 0], [L, 0], [L, r.h]].map(p => new THREE.Vector2(...p)));
          const strip = (w, z, o) => new THREE.PlaneGeometry(len, w).rotateX(-PI / 2).rotateZ(tilt).translate(L / 2 - Math.sin(tilt) * o, r.h / 2 + Math.cos(tilt) * o, z);
          const lit = [[new THREE.ExtrudeGeometry(sh, {depth: W, bevelEnabled: false}).translate(0, 0, -W / 2), color]], trim = [[strip(.16, W / 2 - .12, .02), edge], [strip(.16, .12 - W / 2, .02), edge]];
          for (let i = 1; i < len / 1.2; i++) { const g = new THREE.PlaneGeometry(.14, W - .6).rotateX(-PI / 2).translate(i * 1.2 - len / 2, 0, 0).rotateZ(tilt).translate(L / 2 - Math.sin(tilt) * .015, r.h / 2 + Math.cos(tilt) * .015, 0); lit.push([g, edge]); }
          const m = glows ? {lit, glow: trim} : {lit: lit.concat(trim)};
          if (r.axis === 'x') this.put(m, r.a0, 0, mid, up ? 0 : PI); else this.put(m, mid, 0, r.a0, up ? -PI / 2 : PI / 2);
        }
      },
      done() {
        const a = new THREE.Mesh(LowPoly.mergeGeos(lit), LowPoly.flatVertexMat({side: THREE.DoubleSide})), b = new THREE.Mesh(LowPoly.mergeGeos(glow), LowPoly.nightTrimMat(0xffffff, {vertexColors: true, side: THREE.DoubleSide}));
        for (const p of lit.concat(glow)) p.geo.dispose();
        k.world.add(a, b);
      }
    };
  }
  const merged = parts => LowPoly.mergeGeos(parts.map(([geo, color]) => ({geo, color})));
  // a model that moves by itself, looks only. place(clock, matrix, i) is called for each of the n copies
  function moving(k, parts, n, place, mat) {
    const m = LowPoly.makeInstanced(merged(parts), mat || LowPoly.flatVertexMat({side: THREE.DoubleSide}), Array.from({length: n}, () => ({}))), M = new THREE.Matrix4();
    m.onBeforeRender = () => { for (let i = 0; i < n; i++) { place(k.clock(), M, i); m.setMatrixAt(i, M); } m.instanceMatrix.needsUpdate = true; };
    m.onBeforeRender(); k.world.add(m); return m;
  }
  // sky light, sun and fog
  function light(k, bg, near, far, up, down, sky, sun, sunI, pos) {
    k.scene.background.set(bg); k.scene.fog.color.set(bg); k.scene.fog.near = near; k.scene.fog.far = far;
    k.world.add(new THREE.HemisphereLight(up, down, sky));
    const d = new THREE.DirectionalLight(sun, sunI); d.position.set(...pos); k.world.add(d);
  }
  const outerWalls = (k, h) => { for (const s of [-1, 1]) { k.solid(0, 41 * s, 84, 2, 0, h); k.solid(41 * s, 0, 2, 80, 0, h); } };
  // the fixed things most maps share: middle with steps, two high decks, two side decks
  function base(k, legs) {
    k.solid(0, 0, 12, 12, 0, 2.5);
    for (let i = 1; i <= 4; i++) for (const s of [1, -1]) k.solid(s * (6 + .8 * i - .4), 0, .8, 4, 0, 2.5 - .5 * i);
    for (const s of [1, -1]) {
      k.solid(-16 * s, 16 * s, 6, 6, 5.5, .5); k.floaters.push({x: -16 * s, z: 16 * s, top: 6});
      if (legs) for (const dx of [2.6, -2.6]) for (const dz of [2.6, -2.6]) k.solid(-16 * s + dx, 16 * s + dz, .35, .35, 0, 5.5);
      k.solid(30 * s, 0, 5, 12, 0, 3.5); k.floaters.push({x: 30 * s, z: 0, top: 3.5});
    }
  }
  const ride = a => [Math.sin(a) * 18, Math.cos(a) * 10]; // round the middle, past both high decks
  const onRide = y => (t, o) => o.set(Math.sin(t * .22) * 18, y, Math.cos(t * .22) * 10);

  // ================= Theme Park =================
  const P = {red: 0xe8413c, white: 0xf6efe0, yellow: 0xffc933, blue: 0x2f8fd8, teal: 0x25b7a8, pink: 0xff7fb0, purple: 0x8b5cd6, dark: 0x3a2f45, path: 0xd8bf96, steel: 0x9aa7b5};
  // striped block with a cloth edge and light bulbs round the top
  function parkBlock(w, d, h, a, b) {
    const lit = [[bx(w, h - .02, d), a], [bx(w + .16, .3, d + .16, 0, h - .32), P.yellow], [bx(w + .12, .35, d + .12), P.dark]], glow = [];
    for (const [side, len, off] of [[0, w, d], [1, d, w], [2, w, d], [3, d, w]]) {
      const n = Math.max(3, Math.round(len / 1.1) | 1), s = len / n;
      for (let i = 0; i < n; i++) {
        const u = -len / 2 + s * (i + .5);
        if (i % 2) lit.push([face(s, h - .7, u, h / 2, off / 2 + .02).rotateY(side * PI / 2), b]);
        lit.push([new THREE.CircleGeometry(s / 2, 4, PI, PI).translate(u, h - .32, off / 2 + .1).rotateY(side * PI / 2), i % 2 ? a : b]);
        if (i % 2 === 0) glow.push([face(.18, .18, u, h - .17, off / 2 + .14).rotateY(side * PI / 2), 0xfff1b0]);
      }
    }
    lit.push([flat(w - .5, d - .5, 0, h + .012, 0), b], [flat(w - 1.3, d - 1.3, 0, h + .024, 0), a]);
    return {lit, glow};
  }
  const parkGift = c => ({lit: [[bx(3, 1.2, 3), c], [bx(3.04, 1.2, .5, 0, .01), P.white], [bx(.5, 1.2, 3.04, 0, .015), P.white]]});
  function parkCarousel() {
    const lit = [[LowPoly.chamferBoxGeo(12, 2.4, 12, 1.1).translate(0, 1.2, 0), P.red], [LowPoly.chamferBoxGeo(12.1, .3, 12.1, 1.1).translate(0, 2.33, 0), P.yellow], [disc(5.5, 24, 0, 2.5, 0), P.white], [cy(.6, .7, 4.6, 8, 0, 2.5), P.yellow]], glow = [];
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * PI * 2, b = (i + 1) / 12 * PI * 2, r = 6.2, g = new THREE.BufferGeometry(), p = (q, y, rr) => [Math.sin(q) * rr, y, Math.cos(q) * rr];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...p(a, 7.1, r), ...p(b, 7.1, r), 0, 9.6, 0, ...p(a, 7.1, r), ...p(a, 6.5, r), ...p(b, 6.5, r), ...p(a, 7.1, r), ...p(b, 6.5, r), ...p(b, 7.1, r)], 3));
      lit.push([g, i % 2 ? P.red : P.white]); glow.push([ball(.13, ...p(a, 6.5, r), 0), 0xfff1b0]);
      if (i % 3 === 0) lit.push([disc(1.6, 3, 0, 0, 0).scale(1, 1, 1).rotateY(a).translate(Math.sin(a) * 4.2, 2.512, Math.cos(a) * 4.2), P.teal]);
    }
    lit.push([ball(.4, 0, 9.8, 0), P.yellow]);
    for (const s of [1, -1]) for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i; lit.push([bx(.8, h, 4, s * (6 + .8 * i - .4)), i % 2 ? P.white : P.blue]); glow.push([bx(.05, .08, 3.6, s * (6.4 + .8 * i - .4), h - .12), 0xfff1b0]); }
    return {lit, glow};
  }
  const parkHorse = [[bx(.5, .55, 1.3, 0, .75), P.white], [bx(.3, .7, .35, 0, 1.1, .6).rotateX(.12), P.white], [bx(.28, .3, .6, 0, 1.75, .95), P.white], [bx(.1, .75, .3, 0, 1.15, .38), P.pink], [bx(.54, .2, .5, 0, 1.2, 0), P.purple], [bx(.12, .7, .12, .17, .1, .5), P.white], [bx(.12, .7, .12, -.17, .1, .3), P.white], [bx(.12, .7, .12, .17, .1, -.5), P.white], [bx(.12, .7, .12, -.17, .1, -.4), P.white], [cy(.05, .05, 4, 4, 0, 0), P.yellow]];
  function parkCars() { // three bumper cars in a row: 8 x 1.6 x 1.4
    const lit = [];
    [P.red, P.teal, P.purple].forEach((c, i) => {
      const x = (i - 1) * 2.68;
      lit.push([LowPoly.chamferBoxGeo(2.64, .5, 1.6, .35).translate(x, .3, 0), P.dark], [LowPoly.chamferBoxGeo(2.3, .75, 1.35, .3).translate(x, .85, 0), c], [bx(.3, .6, 1.1, x - .75, .8), P.white], [bx(.5, .5, 1.1, x + .75, .85), c], [bx(.05, .18, .4, x + 1.17, .75), P.yellow], [cy(.03, .03, 1.5, 4, x - .95, .6), P.steel]);
    });
    return {lit, glow: [-1, 0, 1].map(i => [bx(.2, .1, .2, i * 2.68 - .95, 2.1), 0xfff1b0])};
  }
  function parkPole(i) { // candy pole 2.2 x 2.2 x 9
    const lit = [[cy(1.1, 1.1, .5, 8), P.dark]], c = [P.red, P.blue, P.purple, P.teal][i % 4];
    for (let j = 0; j < 8; j++) lit.push([new THREE.CylinderGeometry(1.02, 1.02, 1, 8).rotateY(j * .2).translate(0, 1 + j, 0), j % 2 ? P.white : c]);
    return {lit, glow: [[ball(.85, 0, 8.9, 0), 0xffe9a0]]};
  }
  function parkPopcorn() {
    const m = parkBlock(1.9, 1.9, 1.7, P.red, P.white);
    for (const [x, z] of [[-.5, -.5], [.5, -.4], [-.4, .5], [.5, .5], [0, 0]]) m.lit.push([ball(.42, x, 1.65, z, 0), 0xfff0b8]);
    return m;
  }
  function parkBell(c) { // strength game on the empty corners
    const m = parkBlock(5.2, 5.2, 2.2, c, P.white);
    m.lit.push([bx(.8, 6, .8, 0, 2.2), P.blue], [cy(.7, .7, .3, 8).rotateX(PI / 2).translate(0, 8.1, 0), P.yellow]);
    for (let i = 0; i < 6; i++) m.glow.push([face(.5, .2, 0, 3 + i * .8, .42), [P.teal, P.yellow, P.red][i >> 1]]);
    return m;
  }
  function parkClown(c) { // you run into the clown's mouth
    const lit = [[new THREE.TorusGeometry(2, .42, 5, 14).translate(0, 1.95, 0), P.red], [new THREE.RingGeometry(2.2, 3.1, 18).translate(0, 2.4, -.15), P.white]];
    for (const s of [-1, 1]) lit.push([ball(.62, s * 1.05, 5.1, .1), 0xffffff], [ball(.28, s * 1.05, 5.1, .62), P.dark], [ball(1, s * 3, 4.3, -.2), 0xff8a1f], [ball(.85, s * 3.3, 3, -.2), 0xff8a1f], [ball(.8, s * 2.4, 5.4, -.2), 0xff8a1f]);
    lit.push([new THREE.CircleGeometry(2.3, 14, 0, PI).translate(0, 4.4, -.2), P.white], [cy(.05, .9, 1.7, 8, 0, 6.3, -.2), P.blue], [ball(.25, 0, 8.1, -.2), P.yellow]);
    return {lit, glow: [[ball(.45, 0, 4.35, .35), 0xff5a4a], [new THREE.TorusGeometry(1.56, .07, 5, 20).translate(0, 1.75, 0), c]]};
  }
  function themePark(k) {
    light(k, 0x9fd8f5, 75, 230, 0xffffff, 0x9fb089, .72, 0xfff0cc, .5, [22, 40, 16]);
    k.floor(0x7db85c); outerWalls(k, 4);
    const S = stage(k), cols = [P.red, P.blue, P.purple, P.teal, P.pink], extras = [];
    k.layout({cols, tow: cols, mesa: 11.5, towerModel: true, rampModel: true, mesaModel: true, p1: 0xffd23c, p2: 0x5ad7ff, extra: (x, z, c) => { k.solid(x, z, 5.2, 5.2, 0, 2.2); k.solid(x, z, .8, .8, 2.2, 6); extras.push([x, z, c]); }});
    base(k, true); k.solid(0, 0, 1.3, 1.3, 2.5, 4.6);
    const posts = [[16.9, 3.4], [16.9, -3.4], [-16.9, 3.4], [-16.9, -3.4], [-4.5, 9.7], [4.5, -9.7]];
    for (const [x, z] of posts) k.solid(x, z, .5, .5, 0, 4.2);
    const {walls, pillars, crates} = k.shuffled();
    // paths: a cross, a round square in the middle and small squares under the corners
    for (const [w, d, y] of [[9, 80, .01], [80, 9, .013]]) S.put({lit: [[flat(w, d, 0, y, 0), P.path]]});
    S.put({lit: [[disc(17, 28, 0, .016, 0), 0xe4cfa8], [disc(13, 28, 0, .02, 0), P.path], ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => [disc(9, 16, x * 27, .01, z * 27), 0xe4cfa8])]});
    S.put(parkCarousel());
    for (const t of k.towers) { const c = cols[t.i]; S.put(parkBlock(t.S, t.S, t.h, c, P.white), t.x, 0, t.z); if (t.look) S.put(parkGift(cols[(t.i + 1) % 4]), t.x + t.sx * (t.S / 2 - 1.5), t.h, t.z + t.sz * (t.S / 2 - 1.5)); }
    for (const s of [1, -1]) {
      S.put(parkBlock(6, 6, 2, P.teal, P.yellow), 11.5 * s, 0, 11.5 * s); S.put(parkBlock(2, 2, 1.2, P.pink, P.white), 11.5 * s, 0, 7.5 * s);
      const deck = {lit: [[bx(6, .5, 6, 0, 5.5), P.purple], [flat(5.4, 5.4, 0, 6.012, 0), P.pink], [flat(4, 4, 0, 6.024, 0), P.white]], glow: []};
      for (const x of [2.6, -2.6]) for (const z of [2.6, -2.6]) deck.lit.push([bx(.35, 5.5, .35, x, 0, z), P.white]);
      for (let q = 0; q < 4; q++) for (let i = -2; i <= 2; i++) { deck.lit.push([new THREE.CircleGeometry(.6, 4, PI, PI).translate(i * 1.2, 5.5, 3.02).rotateY(q * PI / 2), i % 2 ? P.white : P.purple]); deck.glow.push([face(.2, .2, i * 1.2, 5.75, 3.04).rotateY(q * PI / 2), 0xfff1b0]); }
      S.put(deck, -16 * s, 0, 16 * s);
      const stand = parkBlock(5, 12, 3.5, s > 0 ? P.blue : P.red, P.white);
      for (const q of [0, PI]) for (const z of [-3.6, 0, 3.6]) stand.glow.push([face(2.2, 1.1, 0, 1.7, 0).translate(z, 0, 2.55).rotateY(q + PI / 2), 0xffe2a0]);
      S.put(stand, 30 * s, 0, 0);
    }
    walls.forEach(([x, z, w, d]) => { k.solid(x, z, w, d, 0, 1.4); S.put(parkCars(), x, 0, z, w > d ? 0 : PI / 2); });
    pillars.forEach(([x, z], i) => { k.solid(x, z, 2.2, 2.2, 0, 9); S.put(parkPole(i), x, 0, z); });
    for (const [x, z] of crates) { k.solid(x, z, 2, 2, 0, 2); S.put(parkPopcorn(), x, 0, z); }
    for (const [x, z, c] of extras) S.put(parkBell(c), x, 0, z);
    S.ramps(0xf0d9a8, P.red);
    for (const p of k.portals) S.put(parkClown(p.col), p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    // coaster track under the cart
    const rail = (a, r) => { const [x, z] = ride(a), n = Math.hypot(x / 324, z / 100); return [x + x / 324 / n * r, z + z / 100 / n * r]; }, track = {lit: []};
    for (let i = 0; i < 56; i++) {
      const a = i / 56 * PI * 2, b = (i + 1) / 56 * PI * 2;
      for (const r of [-.7, .7]) { const p = rail(a, r), q = rail(b, r); track.lit.push([beam([p[0], 4.45, p[1]], [q[0], 4.45, q[1]], .16), P.red]); }
      const p = rail(a, -.9), q = rail(a, .9); track.lit.push([beam([p[0], 4.3, p[1]], [q[0], 4.3, q[1]], .14), P.steel]);
    }
    for (const [x, z] of posts) track.lit.push([bx(.5, 4.2, .5, x, 0, z), P.white]);
    S.put(track);
    // fence, flags, and what stands outside: tents and a track with a loop
    for (let q = 0; q < 4; q++) { const f = {lit: [[bx(84, 3.7, .3, 0, 0, -40.2), P.white], [bx(84, .3, .6, 0, 3.7, -40.2), P.red]]}; for (let i = -9; i <= 9; i++) f.lit.push([face(2.1, 3, i * 4.2, 1.8, -40.03), i % 2 ? P.blue : P.pink], [new THREE.ConeGeometry(.5, 1, 4).translate(i * 4.2, 4.5, -40.2), P.yellow]); S.put(f, 0, 0, 0, q * PI / 2); }
    [[-52, -30], [54, 12], [-54, 26], [30, 56], [-26, 58]].forEach(([x, z], i) => { const c = cols[i % 5], m = {lit: []}; for (let j = 0; j < 10; j++) { const a = j / 10 * PI * 2; m.lit.push([new THREE.ConeGeometry(11, 9, 1, 1, true, a, PI / 5).translate(0, 12, 0), j % 2 ? P.white : c], [new THREE.CylinderGeometry(9.5, 9.5, 8, 1, 1, true, a, PI / 5).translate(0, 4, 0), j % 2 ? c : P.white]); } m.lit.push([bx(.2, 3, .2, 0, 16), P.steel], [face(2, 1, 1, 18.4, 0), P.yellow]); S.put(m, x, 0, z); });
    const loop = {lit: []}, path = []; for (let i = 0; i <= 70; i++) { const u = i / 70, a = (u - .35) / .3 * PI * 2; path.push(u < .35 ? [-60 + u / .35 * 52, 8 + 9 * Math.cos(u / .35 * PI * 2) ** 2 - 6 * u, 62] : u < .65 ? [-8 + (u - .35) * 26 + Math.sin(a) * 10, 15.5 - Math.cos(a) * 10, 62 + (u - .35) * 10] : [(u - .65) / .35 * 60, 8 + 9 * Math.sin((u - .65) / .35 * PI * 1.5) ** 2, 65]); }
    for (let i = 0; i < 70; i++) { loop.lit.push([beam(path[i], path[i + 1], .7), P.red]); if (i % 5 === 0) loop.lit.push([beam([path[i][0], 0, path[i][2] + 1], path[i], .35), P.white]); }
    S.put(loop); S.done();
    // things that turn: horses, ferris wheel and its seats
    const E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    moving(k, parkHorse, 6, (t, m, i) => { const a = t * .45 + i / 6 * PI * 2; m.compose(V.set(Math.sin(a) * 4.7, 2.75 + .3 * Math.sin(t * 2 + i * 2), Math.cos(a) * 4.7), Q.setFromEuler(E.set(0, a + PI / 2, 0)), one); });
    const wheel = []; for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, b = (i + 1) / 16 * PI * 2, p = (q, r, z) => [Math.sin(q) * r, Math.cos(q) * r, z]; for (const z of [-1.4, 1.4]) wheel.push([beam(p(a, 19, z), p(b, 19, z), .5), P.pink]); if (i % 2 === 0) wheel.push([beam([0, 0, 0], p(a, 19, 0), .35), P.white]); wheel.push([beam(p(a, 19, -1.4), p(a, 19, 1.4), .3), P.yellow]); }
    moving(k, wheel, 1, (t, m) => m.compose(V.set(6, 24, -62), Q.setFromEuler(E.set(0, 0, t * .12)), one));
    moving(k, [[bx(2.6, 1.6, 2.2, 0, -2.6), P.teal], [cy(.1, 1.8, .9, 6, 0, -.6), P.yellow], [bx(.15, 1.2, .15, 1.1, -1.4), P.white], [bx(.15, 1.2, .15, -1.1, -1.4), P.white]], 8, (t, m, i) => { const a = -t * .12 + i / 8 * PI * 2; m.compose(V.set(6 + Math.sin(a) * 19, 24 + Math.cos(a) * 19, -62), Q.set(0, 0, 0, 1), one); });
    k.world.add(new THREE.Mesh(merged([[beam([-4, 0, -64], [6, 24, -64], .9), P.white], [beam([16, 0, -64], [6, 24, -64], .9), P.white], [beam([-4, 0, -60], [6, 24, -60], .9), P.white], [beam([16, 0, -60], [6, 24, -60], .9), P.white]]), LowPoly.flatVertexMat()));
    const cart = new THREE.Mesh(merged([[LowPoly.chamferBoxGeo(4, .7, 4, .5).translate(0, .35, 0), P.blue], [flat(3.4, 3.4, 0, .71, 0), P.yellow], [bx(2.6, .25, .3, 0, .3, 2), P.white], [bx(4.1, .12, 4.1, 0, .5), P.white]]), LowPoly.flatVertexMat());
    k.addMover(4, 4, .7, onRide(5.4), P.red, null, cart);
    k.spawns.push([3.4, 3.4, 2.5]); k.rare(3.4, -3.4);
    k.hill({x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: new THREE.Vector3(11, 0, 0)});
    k.signs(() => [k.wallSign('THEME PARK', -39.4, 0, '#fff', false, 7.4, 26), k.wallSign('BEAMCADE', 39.4, PI, '#fff', false, 7.4, 26)]);
  }

  // ================= Haunted House =================
  const H = {wood: 0x5b3a2c, dark: 0x33232b, plank: 0x6e4a36, stone: 0x6d6a78, slab: 0x8a8796, red: 0x8e2036, gold: 0xc99a3a, green: 0x6dff7a, fire: 0xffa63a, moon: 0xa9c8ff, pump: 0xe06a1c, bone: 0xe6dfcc, violet: 0xa066ff};
  const candle = (x, y, z, h = .5) => ({lit: [[cy(.1, .12, h, 6, x, y, z), H.bone]], glow: [[new THREE.OctahedronGeometry(.13).scale(.8, 1.7, .8).translate(x, y + h + .2, z), H.fire]]});
  const join = (...ms) => ({lit: ms.flatMap(m => m.lit || []), glow: ms.flatMap(m => m.glow || [])});
  function hauntAltar() {
    const m = {lit: [[LowPoly.chamferBoxGeo(12, 2.2, 12, 1).translate(0, 1.1, 0), H.stone], [LowPoly.chamferBoxGeo(12.05, .36, 12.05, 1).translate(0, 2.32, 0), H.slab], [disc(4.9, 20, 0, 2.512, 0), H.dark], [cy(1.2, .9, 1.4, 8, 0, 2.5), H.dark], [cy(1.3, 1.3, .2, 8, 0, 3.7), H.stone]], glow: [[disc(1.1, 8, 0, 3.92, 0), H.green], [new THREE.RingGeometry(4.5, 4.7, 24).rotateX(-PI / 2).translate(0, 2.525, 0), H.violet]]};
    for (let i = 0; i < 5; i++) { const a = i * 4 / 5 * PI, b = (i + 1) * 4 / 5 * PI; m.glow.push([beam([Math.sin(a) * 4.5, 2.52, Math.cos(a) * 4.5], [Math.sin(b) * 4.5, 2.52, Math.cos(b) * 4.5], .07), H.violet]); }
    for (const s of [1, -1]) for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i; m.lit.push([bx(.8, h, 4, s * (6 + .8 * i - .4)), i % 2 ? H.slab : H.stone], [flat(.8, 1.8, s * (6 + .8 * i - .4), h + .012, 0), H.red]); }
    return join(m, ...[[5.2, 5.2], [-5.2, 5.2], [5.2, -5.2], [-5.2, -5.2]].flatMap(([x, z]) => [candle(x, 2.5, z, .7), candle(x * .92, 2.5, z, .4)]));
  }
  function hauntShelf(S, h) { // a tower is a bookcase, with books on all sides
    const m = {lit: [[bx(S, h - .02, S), H.dark], [bx(S + .14, .3, S + .14, 0, h - .31), H.wood], [bx(S + .14, .4, S + .14), H.wood], [flat(S - .6, S - .6, 0, h + .012, 0), H.red], [flat(S - 1.6, S - 1.6, 0, h + .024, 0), H.plank]], glow: []}, books = [0x8e2036, 0x2f6b5a, 0xc99a3a, 0x4a4f9a, 0x9a8f7a, 0x6b3f7a];
    const rows = Math.max(2, Math.floor((h - .7) / 1.1)), rh = (h - .7) / rows;
    for (let q = 0; q < 4; q++) for (let r = 0; r < rows; r++) {
      const y = .4 + r * rh; m.lit.push([bx(S, .1, .12, 0, y, S / 2).rotateY(q * PI / 2), H.wood]);
      for (let x = -S / 2 + .3, i = 0; x < S / 2 - .5; i++) { const n = (i * 7 + r * 5 + q * 3) % 11, w = .28 + n % 3 * .1, bh = rh * (.62 + n % 4 * .08); if (n) m.lit.push([face(w, bh, x + w / 2, y + .1 + bh / 2, S / 2 + .03).rotateY(q * PI / 2), books[n % 6]]); x += w + .05; }
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.lit.push([bx(.3, h, .3, x * (S / 2 - .1), 0, z * (S / 2 - .1)), H.wood]);
    return m;
  }
  const hauntChest = (w, h, d) => ({lit: [[bx(w, h * .62, d), H.wood], [LowPoly.chamferBoxGeo(w, h * .38, d, .3).translate(0, h * .81, 0), H.plank], [bx(w + .05, .12, d + .05, 0, h * .58), H.gold], [bx(.4, h - .02, d + .06, -w * .32), H.gold], [bx(.4, h - .02, d + .06, w * .32), H.gold]], glow: [[bx(.5, .3, d + .1, 0, h * .5), H.green]]});
  function hauntTomb() {
    return {lit: [[LowPoly.chamferBoxGeo(6, 1.7, 6, .4).translate(0, .85, 0), H.stone], [bx(6, .3, 6, 0, 1.7), H.slab], [flat(.7, 4, 0, 2.012, 0), H.dark], [flat(2.6, .7, 0, 2.02, -.7), H.dark]], glow: [0, 1, 2, 3].map(q => [face(3.4, .08, 0, 1.55, 3.02).rotateY(q * PI / 2), H.green])};
  }
  function hauntLamp() { // chandelier: a deck on chains, height 6
    const m = {lit: [[bx(6, .5, 6, 0, 5.5), H.wood], [flat(5.4, 5.4, 0, 6.012, 0), H.plank], [bx(6.1, .16, 6.1, 0, 5.52), H.gold], [cy(.9, .2, .9, 6, 0, 4.6), H.gold]], glow: [[ball(.35, 0, 4.4, 0), H.fire]]};
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.lit.push([beam([x * 2.8, 6, z * 2.8], [0, 14, 0], .1), H.gold]);
    return join(m, ...[[3.1, 3.1], [-3.1, 3.1], [3.1, -3.1], [-3.1, -3.1], [3.1, 0], [-3.1, 0], [0, 3.1], [0, -3.1]].map(([x, z]) => candle(x, 5.7, z, .5)));
  }
  function hauntHearth() { // side deck 5 x 12 x 3.5: a long fireplace, open on both sides
    const m = {lit: [[bx(5, 3.2, 12), H.stone], [bx(5.1, .32, 12.1, 0, 3.2), H.wood], [flat(3.6, 10.6, 0, 3.53, 0), H.red]], glow: []};
    for (const s of [1, -1]) for (const z of [-3.6, 0, 3.6]) {
      m.lit.push([bx(.1, 2.1, 2.5, s * 2.5, .1, z), 0x18121a]);
      for (const [o, h] of [[-.6, .9], [0, 1.4], [.6, 1]]) m.glow.push([new THREE.ConeGeometry(.38, h, 5).translate(s * 2.42, .2 + h / 2, z + o), o ? H.fire : 0xffd76a]);
    }
    return m;
  }
  function hauntGraves() { // cover 8 x 1.2 x 1.6
    const m = {lit: [[bx(8, 1.05, 1), H.stone], [bx(8, .3, 1.2), H.dark]]};
    for (const x of [-2.7, 0, 2.7]) m.lit.push([bx(1.9, 1.25, 1.1, x), H.slab], [new THREE.CylinderGeometry(.95, .95, 1.1, 10, 1, false, 0, PI).rotateZ(PI / 2).rotateY(PI / 2).scale(1, .36, 1).translate(x, 1.25, 0), H.slab], [bx(.16, .8, 1.16, x, .5), H.dark], [bx(.6, .16, 1.16, x, .95), H.dark]);
    return m;
  }
  function hauntColumn() {
    const m = {lit: [[bx(2.2, .6, 2.2), H.slab], [cy(.95, 1.05, 7.6, 8, 0, .6), H.stone], [bx(2.2, .8, 2.2, 0, 8.2), H.slab]], glow: []};
    for (let q = 0; q < 4; q++) { m.lit.push([bx(.16, .7, .35, 0, 3, 1.05).rotateY(q * PI / 2), H.gold]); m.glow.push([new THREE.OctahedronGeometry(.24).scale(.8, 1.7, .8).translate(0, 4.05, 1.15).rotateY(q * PI / 2), H.green]); }
    return m;
  }
  function hauntPumpkin() {
    const m = {lit: [[LowPoly.chamferBoxGeo(2, 1.75, 2, .5).translate(0, .87, 0), H.pump], [cy(.12, .2, .4, 5, 0, 1.7), 0x4d7a3a]], glow: []}, tri = (x, y, r, up) => new THREE.CircleGeometry(r, 3, up ? PI / 2 : -PI / 2).translate(x, y, 1.02);
    for (let q = 0; q < 4; q++) for (const g of [tri(-.4, 1.15, .24, 1), tri(.4, 1.15, .24, 1), face(1.1, .2, 0, .55, 1.02), tri(-.3, .5, .16), tri(.3, .5, .16)]) m.glow.push([g.rotateY(q * PI / 2), 0xffd23c]);
    return m;
  }
  function hauntPainting(c) { // the portal is the picture in a big gold frame
    const lit = [[face(4.2, 4.2, 0, 2.15, -.3), 0x1b1424]];
    for (const s of [-1, 1]) lit.push([bx(.55, 4.6, .4, s * 2.15), H.gold], [ball(.42, s * 2.15, 4.55, .05, 0), H.gold]);
    lit.push([bx(4.8, .55, .4, 0, 4), H.gold], [bx(1.4, .6, .3, 0, 4.5), H.gold]);
    return {lit, glow: [[new THREE.TorusGeometry(1.56, .07, 5, 20).translate(0, 1.75, 0), c], ...[-.25, .25].map(x => [ball(.11, x, 4.8, .2, 0), 0xff4a3a])]};
  }
  function hauntPicture(i) {
    const skin = [0x9fb58a, 0xb0a0c8, 0xc8b090][i % 3], lit = [[bx(4, 5, .2), H.gold], [face(3.4, 4.4, 0, 2.5, .12), 0x2a1c30], [new THREE.CircleGeometry(.85, 8).scale(1, 1.25, 1).translate(0, 2.9, .14), skin], [new THREE.CircleGeometry(1.4, 8, 0, PI).translate(0, .4, .15), H.red]];
    return {lit, glow: [-.32, .32].map(x => [new THREE.CircleGeometry(.13, 6).translate(x, 3.05, .17), H.fire])};
  }
  const hauntWindow = {lit: [[bx(5, .35, .4, 0, -.35), H.wood], [bx(.18, 6, .14, 0, 0, .1), H.dark], [bx(4.4, .18, .14, 0, 2.6, .1), H.dark]], glow: [[face(4.4, 5, 0, 2.5, .06), 0x39508a], [new THREE.CircleGeometry(2.2, 10, 0, PI).translate(0, 5, .06), 0x39508a], [new THREE.CircleGeometry(.75, 12).translate(1, 4.3, .08), 0xf2f0d8]]};
  function hauntedHouse(k) {
    light(k, 0x000000, 40, 150, 0xc8b8ff, 0x8a7080, 6.5, 0xbfd0ff, 7, [-20, 36, 12]); k.scene.background.setRGB(.62, .42, 1.1); // it is always night here, so the game dims this by a lot
    k.floor(0x4a3338); outerWalls(k, 14);
    const S = stage(k), cols = [H.violet, H.green, H.fire, 0xff5a6a, H.moon], extras = [];
    k.layout({cols, tow: cols, mesa: 11.5, towerModel: true, rampModel: true, mesaModel: true, p1: H.violet, p2: H.green, extra: (x, z) => { k.solid(x, z, 5, 5, 0, 2.5); extras.push([x, z]); }});
    base(k, false); k.solid(0, 0, 2.4, 2.4, 2.5, 1.4);
    const {walls, pillars, crates} = k.shuffled();
    const floor = {lit: [[flat(5, 80, 0, .014, 0), H.red], [flat(80, 5, 0, .018, 0), H.red], [disc(12, 24, 0, .022, 0), H.red], [disc(10.8, 24, 0, .026, 0), 0x5c1830]]};
    for (let i = -19; i <= 19; i++) floor.lit.push([flat(.1, 80, i * 2.1, .008, 0), 0x2c1d24]);
    S.put(floor); S.put(hauntAltar());
    for (const t of k.towers) { S.put(hauntShelf(t.S, t.h), t.x, 0, t.z); if (t.look) S.put(hauntChest(3, 1.2, 3), t.x + t.sx * (t.S / 2 - 1.5), t.h, t.z + t.sz * (t.S / 2 - 1.5)); }
    for (const s of [1, -1]) { S.put(hauntTomb(), 11.5 * s, 0, 11.5 * s); S.put(hauntChest(2, 1.2, 2), 11.5 * s, 0, 7.5 * s); S.put(hauntLamp(), -16 * s, 0, 16 * s); S.put(hauntHearth(), 30 * s, 0, 0); }
    walls.forEach(([x, z, w, d]) => { k.solid(x, z, w, d, 0, 1.6); S.put(hauntGraves(), x, 0, z, w > d ? 0 : PI / 2); });
    pillars.forEach(([x, z]) => { k.solid(x, z, 2.2, 2.2, 0, 9); S.put(hauntColumn(), x, 0, z); });
    for (const [x, z] of crates) { k.solid(x, z, 2, 2, 0, 2); S.put(hauntPumpkin(), x, 0, z); }
    for (const [x, z] of extras) S.put(hauntChest(5, 2.5, 5), x, 0, z);
    S.ramps(H.plank, H.red);
    for (const p of k.portals) S.put(hauntPainting(p.col), p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    for (let q = 0; q < 4; q++) {
      const w = {lit: [[bx(82, 14, .3, 0, 0, -40.15), 0x4b3a5c], [bx(82, 2.6, .2, 0, 0, -39.9), H.wood], [bx(82, .3, .35, 0, 2.6, -39.85), H.gold], [bx(82, .5, .6, 0, 13.5, -39.8), H.wood]], glow: []};
      for (let i = -9; i <= 9; i++) w.lit.push([bx(.35, 10.6, .12, i * 4.4 + 2.2, 2.9, -39.95), 0x5c4870]);
      S.put(w, 0, 0, 0, q * PI / 2);
      const at = (m, u, y) => { const c = Math.cos(q * PI / 2), s = Math.sin(q * PI / 2); S.put(m, u * c - 39.8 * s, y, -u * s - 39.8 * c, q * PI / 2); };
      for (const u of [-30.8, 30.8]) at(hauntWindow, u, 4.6);
      for (const u of [-22, 22]) at(hauntPicture(q + (u > 0)), u, 5);
    }
    S.put({lit: [-32, -16, 0, 16, 32].map(z => [bx(82, .8, .7, 0, 13.4, z), H.dark])});
    S.done();
    // ghosts high under the roof, looks only. Up there nobody takes them for a player
    const E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), W = 0xdfe8ff;
    moving(k, [[ball(.8, 0, .6, 0), W], [cy(.8, 1.05, 1.5, 7, 0, -1), W], ...[0, 1, 2, 3, 4, 5, 6].map(i => [new THREE.ConeGeometry(.38, .7, 4).rotateX(PI).translate(Math.sin(i * .9) * .72, -1.25, Math.cos(i * .9) * .72), W]), [ball(.17, .3, .75, .72, 0), 0x181020], [ball(.17, -.3, .75, .72, 0), 0x181020], [ball(.2, 0, .3, .78, 0), 0x181020]], 6,
      (t, m, i) => { const a = t * (.16 + i * .02) + i * 1.9, r = 14 + i * 3.4; m.compose(V.set(Math.sin(a) * r, 10.6 + Math.sin(t * 1.3 + i) * .6, Math.cos(a) * r), Q.setFromEuler(E.set(0, a + PI / 2, 0)), one); }, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: .62, depthWrite: false}));
    const rug = [[bx(4, .14, 4, 0, .36), H.red], [flat(3.4, 3.4, 0, .512, 0), H.gold], [flat(3, 3, 0, .52, 0), 0x3b2f7a], [new THREE.RingGeometry(.7, 1, 4).rotateX(-PI / 2).translate(0, .53, 0), H.gold]];
    for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) rug.push([bx(.12, .06, .4, i * .44, .38, s * 2.15), H.gold]);
    const g = new THREE.Group(); g.add(new THREE.Mesh(merged(rug), LowPoly.flatVertexMat()), new THREE.Mesh(merged([[bx(4.06, .05, 4.06, 0, .4), H.violet]]), LowPoly.nightTrimMat(0xffffff, {vertexColors: true})));
    k.addMover(4, 4, .5, onRide(5.4), H.gold, null, g);
    k.spawns.push([3.6, 3.6, 2.5]); k.rare(3.6, -3.6);
    k.hill({x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: new THREE.Vector3(11, 0, 0)});
    k.signs(() => [k.wallSign('HAUNTED HOUSE', -39.5, 0, '#7dff8a', true, 11.4, 26), k.wallSign('BEAMCADE', 39.5, PI, '#a066ff', true, 11.4, 26)]);
  }

  // ================= Pirate Ships =================
  // Own layout: two ships side by side, the second is the first turned half round, so both teams have the same. The sea is shallow, you can walk back to a gangplank.
  const S7 = {hull: 0x6b432c, wale: 0x8a5a38, deck: 0xc09058, plank: 0xa87848, sail: 0xf0e6cf, black: 0x2a2530, gold: 0xe0b040, rock: 0x75706a, sand: 0xe6cf98, sea: 0x2b8fb0, kraken: 0x9a3f7a, sucker: 0xf0a8c0, green: 0x3f9a4a, rope: 0xcbb285};
  const DECK = 3, STERN = 6, BOW = 4.6;
  function shipModel(col) { // made for the ship at x +18; its own middle is x 0, z 0, stern at +z
    const lit = [], glow = [], prism = (pts, h, y, c) => lit.push([new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), {depth: h, bevelEnabled: false}).rotateX(-PI / 2).translate(0, y, 0), c]);
    prism([[-7, 28], [7, 28], [7, -28], [4, -33], [2, -36], [-2, -36], [-4, -33], [-7, -28]], DECK - .02, 0, S7.hull);
    lit.push([flat(13.4, 55.4, 0, DECK + .005, 0), S7.deck], [flat(7.6, 5, 0, DECK + .005, -30.5), S7.deck], [flat(3.8, 3, 0, DECK + .005, -34.4), S7.deck]);
    for (let i = -6; i <= 6; i++) lit.push([flat(.07, 55, i, DECK + .015, 0), S7.plank]);
    for (const s of [-1, 1]) {
      lit.push([bx(.14, .4, 56, s * 7.02, 1.9), S7.wale], [bx(.14, .3, 56, s * 7.02, .8), col], [bx(.3, .45, 56, s * 6.85, DECK), S7.wale]);
      for (let z = -24; z <= 12; z += 6) lit.push([bx(.1, .9, 1, s * 7.06, 1.05, z), S7.black], [new THREE.CylinderGeometry(.22, .28, 1.1, 7).rotateZ(PI / 2).translate(s * 7.4, 1.5, z), S7.black]);
    }
    // stern house with cabin windows, and the raised bow
    lit.push([bx(14, STERN - DECK - .02, 10, 0, DECK, 23), S7.wale], [flat(13.4, 9.4, 0, STERN + .005, 23), S7.deck], [bx(14.2, .3, 10.2, 0, STERN - .32, 23), col], [bx(14, BOW - DECK - .02, 8, 0, DECK, -24), S7.wale], [flat(13.4, 7.4, 0, BOW + .005, -24), S7.deck], [bx(14.2, .25, 8.2, 0, BOW - .27, -24), col]);
    for (const x of [-4.8, -1.6, 1.6, 4.8]) { glow.push([face(1.7, 1.3, x, 4.5, 28.03), 0xffd98a]); lit.push([bx(.12, 1.4, .1, x, 3.8, 28.05), S7.black], [bx(2, .15, .15, x, 3.7, 28.05), S7.gold]); }
    for (let i = 1; i <= 5; i++) lit.push([bx(3, STERN - DECK - .5 * i, .8, -4.5, DECK, 18 - .8 * i + .4), i % 2 ? S7.plank : S7.deck]);
    for (let i = 1; i <= 3; i++) lit.push([bx(3, BOW - DECK - .5 * i, .8, 4.5, DECK, -20 + .8 * i - .4), i % 2 ? S7.plank : S7.deck]);
    // masts, crow's nest and sails: the sails hang above where anyone stands
    lit.push([cy(.32, .5, 17, 8, 0, DECK, 4), S7.wale], [cy(.3, .5, 14, 8, 0, DECK, -14), S7.wale], [beam([0, 3.6, -35], [0, 8, -39.5], .4), S7.wale]);
    lit.push([bx(5, .4, 5, 0, 10.6, 4), S7.plank], [bx(5.1, .14, 5.1, 0, 10.62, 4), col]);
    const sail = (z, y, w, h, c) => { const g = new THREE.PlaneGeometry(w, h, 4, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -1.3 * Math.cos(p.getX(i) / w * PI) * Math.cos(p.getY(i) / h * PI * .8)); lit.push([g.translate(0, y, z), c], [bx(w + .8, .22, .22, 0, y + h / 2, z), S7.wale]); };
    sail(3.6, 16, 11, 4.6, S7.sail); sail(-14.4, 13, 10, 5, S7.sail);
    lit.push([face(2.6, 1.6, 1.3, 20.6, 4), S7.black], [new THREE.CircleGeometry(.42, 8).translate(1.2, 20.75, 4.03), S7.sail], [face(.5, .3, 1.2, 20.3, 4.03), S7.sail], [new THREE.CircleGeometry(.42, 8).rotateY(PI).translate(1.2, 20.75, 3.97), S7.sail]);
    for (const s of [-1, 1]) for (const z of [-1.5, 9.5]) lit.push([beam([s * 6.8, DECK, z], [0, 14.5, 4], .07), S7.rope]);
    return {lit, glow};
  }
  function shipDoor(c) { // cabin door round the portal
    const lit = [], glow = [[new THREE.TorusGeometry(1.56, .08, 5, 20).translate(0, 1.72, 0), c]];
    for (const s of [-1, 1]) { lit.push([bx(.5, 3.5, .5, s * 2), S7.gold], [bx(.35, .5, .35, s * 2, 2.6, .5), S7.black]); glow.push([bx(.24, .34, .24, s * 2, 2.68, .52), 0xffd98a]); }
    lit.push([bx(4.8, .45, .6, 0, 3.4), S7.gold], [ball(.42, 0, 4.05, .1), S7.sail], [bx(.4, .25, .4, 0, 3.6, .14), S7.sail], [ball(.12, .16, 4.1, .45, 0), S7.black], [ball(.12, -.16, 4.1, .45, 0), S7.black]);
    return {lit, glow};
  }
  function tentacle() { // 1.8 x 1.8, 7 high, with a curl on top
    const lit = [], pt = u => [Math.sin(u * 4) * .22, u * 7, Math.sin(u * 3) * .18];
    for (let i = 0; i < 7; i++) { const u = i / 7, r = .95 - u * .5, [x, y, z] = pt(u); lit.push([cy(r - .07, r, 1.05, 7, x, y, z), i % 2 ? S7.kraken : 0x8a3570], [ball(.17, x, y + .5, z + r * .92, 0), S7.sucker], [ball(.17, x, y + .5, z - r * .92, 0), S7.sucker]); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 1.3; lit.push([ball(.42 - i * .05, .7 - Math.cos(a) * .75, 7.1 + Math.sin(a) * .8, 0), S7.kraken]); }
    return {lit};
  }
  const barrel = () => ({lit: [[cy(.62, .62, .5, 8), S7.wale], [cy(.76, .62, .3, 8, 0, .5), S7.wale], [cy(.62, .76, .3, 8, 0, .8), S7.wale], [cy(.62, .62, .5, 8, 0, 1.1), S7.wale], [cy(.72, .72, .12, 8, 0, .3), S7.black], [cy(.72, .72, .12, 8, 0, 1.2), S7.black]]});
  const cargo = () => ({lit: [[bx(1.6, 1.6, 1.6), S7.plank], ...[0, 1, 2, 3].flatMap(q => [[bx(1.66, .2, .06, 0, 0, .81).rotateY(q * PI / 2), S7.wale], [bx(1.66, .2, .06, 0, 1.4, .81).rotateY(q * PI / 2), S7.wale], [beam([-.7, .2, .82], [.7, 1.4, .82], .14).rotateY(q * PI / 2), S7.wale]])]});
  function pirateShips(k) {
    light(k, 0x9edcf0, 70, 260, 0xffffff, 0x7fa8b0, .72, 0xffe9c0, .5, [26, 34, -12]);
    k.floor(S7.sea);
    const S = stage(k), both = fn => { fn(1); fn(-1); }, teams = [0xd8433a, 0x2f6fd0];
    both(s => {
      const at = (x, z, w, d, y, h) => k.solid(x * s, z * s, w, d, y, h);
      at(18, 0, 14, 56, 0, DECK); at(18, -30.5, 8, 5, 0, DECK); at(18, -34.5, 4, 3, 0, DECK);
      at(18, 23, 14, 10, DECK, STERN - DECK); at(18, -24, 14, 8, DECK, BOW - DECK);
      for (let i = 1; i <= 5; i++) at(13.5, 18 - .8 * i + .4, 3, .8, DECK, STERN - DECK - .5 * i);
      for (let i = 1; i <= 3; i++) at(22.5, -20 + .8 * i - .4, 3, .8, DECK, BOW - DECK - .5 * i);
      for (const e of [-6.85, 6.85]) at(18 + e, 0, .3, 56, DECK, .45);
      at(18, 4, 1, 1, DECK, 17); at(18, -14, 1, 1, DECK, 14); at(18, 4, 5, 5, 10.6, .4); // masts, crow's nest
      k.ramp('x', s * 34, s * 25, Math.min(s * -4, s * 0), Math.max(s * -4, s * 0), DECK); // gangplank on the outer side
      k.ramp('x', s * 4.6, s * 11, Math.min(s * 7, s * 10.5), Math.max(s * 7, s * 10.5), DECK); // and one between the ships
      k.solid(0, s * 16, 22, 2.6, DECK - .4, .4); // rope bridge from deck to deck
      k.ramp('z', s * 10, s * 4, -1.5, 1.5, 2.5); // up to the wreck in the middle
      const n = s > 0 ? 0 : 1;
      k.towers.push({x: 18 * s, z: 23 * s, h: STERN, S: 10, i: n, sx: s, sz: s, look: false});
      k.floaters.push({x: 21 * s, z: -7 * s, top: DECK}, {x: 18 * s, z: 6 * s, top: 11});
      for (const [x, z, y] of [[18, 25, STERN], [21, 12, DECK], [15, -8, DECK], [22, -12, DECK], [18, -26, BOW], [20, 6, 11]]) k.spawns.push([x * s, z * s, y]);
      k.portal(20.5 * s, 17.1 * s, 0, -s, DECK, n ? 0xff5a4a : 0x5ad7ff);
      // jump pads: a cannon that shoots you onto the other ship, one up to the crow's nest, one out of the sea
      k.pad(13.4 * s, -9 * s, -s, 0, 15, 14, 0xffc83c, DECK); k.pad(18 * s, -3 * s, 0, s, 17, 2.8, 0x7dff8a, DECK); k.pad(32 * s, 14 * s, -s, 0, 15, 5, 0x5ad7ff, 0);
      for (const [x, z, y] of [[18, 0], [14, 12], [21, -10], [22, 10], [14, -2], [18, 14], [15, -16], [21, 2], [18, 22, STERN], [18, -24, BOW]]) k.waypoints.push(new THREE.Vector3(x * s, y || DECK, z * s));
      for (const [x, z] of [[29, 20], [30, -20], [8, 24], [7, 2], [33, 4]]) k.waypoints.push(new THREE.Vector3(x * s, 0, z * s));
      for (const [x, z] of [[-6, 21], [6.5, -7]]) { k.solid(x * s, z * s, 1.8, 1.8, 0, 7); S.put(tentacle(), x * s, 0, z * s, s > 0 ? 0 : PI); }
      S.put(shipModel(teams[n]), 18 * s, 0, 0, s > 0 ? 0 : PI);
    });
    k.towers.diag = [0, 1];
    // cargo stands somewhere else every round, the same on both ships
    const spots = [[14, 6], [22, 8], [16, -5], [22.5, -3.5], [14, -17], [21.5, -16], [23, 14.5], [15.5, 21], [21, 25.5]].sort(() => k.rnd() - .5).slice(0, 5);
    spots.forEach(([x, z], i) => both(s => { const y = z > 18 ? STERN : DECK; k.solid(x * s, z * s, i % 2 ? 1.6 : 1.4, i % 2 ? 1.6 : 1.4, y, 1.6); S.put(i % 2 ? cargo() : barrel(), x * s, y, z * s); }));
    // the wreck in the middle: a rock with sand and a treasure chest
    k.solid(0, 0, 8, 8, 0, 2.5); k.solid(0, 0, 2, 1.4, 2.5, 1.1);
    const rock = {lit: [[LowPoly.chamferBoxGeo(8, 2.45, 8, 1).translate(0, 1.225, 0), S7.rock], [LowPoly.chamferBoxGeo(7.6, .3, 7.6, 1).translate(0, 2.36, 0), S7.sand], [bx(2, .7, 1.4, 0, 2.5), S7.wale], [LowPoly.chamferBoxGeo(2, .4, 1.4, .3).translate(0, 3.4, 0), S7.wale], [bx(2.05, .1, 1.45, 0, 3.15), S7.gold], [disc(9, 14, 0, .012, 0), 0x6fc0cc], [disc(6.6, 12, 0, .02, 0), S7.sand]], glow: [[bx(1.7, .12, 1.45, 0, 3.12), 0xffe27a]]};
    for (const [x, z] of [[1.6, .6], [-1.5, .8], [1.3, -1], [-1.2, -1.1]]) rock.glow.push([cy(.16, .16, .05, 6, x, 2.52, z), 0xffd23c]);
    S.put(rock);
    both(s => {
      const b = {lit: []}; for (let i = 0; i < 22; i++) b.lit.push([bx(.86, .16, 2.6, i - 10.5, DECK - .17), i % 2 ? S7.plank : S7.deck]);
      for (const z of [-1.3, 1.3]) { b.lit.push([bx(22, .2, .16, 0, DECK - .38, z), S7.rope]); for (let i = 0; i < 8; i++) { const y = u => DECK + .55 + .35 * (u / 11) ** 2, p = -11 + i * 2.75; b.lit.push([beam([p, y(p), z], [p + 2.75, y(p + 2.75), z], .08), S7.rope], [bx(.07, y(p) - DECK, .07, p, DECK, z), S7.rope]); } }
      S.put(b, 0, 0, 16 * s);
    });
    S.ramps(S7.deck, S7.wale);
    for (const p of k.portals) S.put(shipDoor(p.col), p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    // a cannon mouth round the cannon pads
    both(s => S.put({lit: [[cy(1.75, 1.75, .12, 12, 0, 0), S7.black], [beam([-1.9, .1, 1.7], [-1.9, 1.1, 1.7], .2), S7.gold], [beam([-1.9, .1, -1.7], [-1.9, 1.1, -1.7], .2), S7.gold]]}, 13.4 * s, DECK - .1, -9 * s, s > 0 ? 0 : PI));
    // open sea with islands far off, and foam round the hulls
    k.world.add(new THREE.Mesh(new THREE.CircleGeometry(300, 24).rotateX(-PI / 2).translate(0, -.12, 0), new THREE.MeshLambertMaterial({color: 0x267f9e})));
    const far = {lit: [], glow: []}; for (let i = 0; i < 60; i++) { const a = i * 2.399, r = 8 + i * 1.05, x = Math.cos(a) * r, z = Math.sin(a) * r; far.lit.push([flat(1.4 + i % 3 * .7, .13, x, r > 40 ? -.1 : .012, z), 0xa8dcea]); }
    [[-95, 60, 15], [105, -40, 19], [30, 120, 17], [-70, -90, 14]].forEach(([x, z, r]) => { far.lit.push([cy(r * .72, r, 2.4, 10, x, -.4, z), S7.sand], [cy(r * .3, r * .6, r * .5, 7, x, 1.8, z), S7.green]); for (const [dx, dz] of [[r * .6, 0], [-r * .5, r * .3], [0, -r * .6]]) { const top = [x + dx + 1.5, 12, z + dz]; far.lit.push([beam([x + dx, 1.5, z + dz], top, .6), S7.plank]); for (let j = 0; j < 6; j++) { const a = j / 6 * PI * 2; far.lit.push([beam(top, [top[0] + Math.cos(a) * 4.5, 10.8, top[2] + Math.sin(a) * 4.5], .7), S7.green]); } } });
    // buoys show where the arena ends
    for (let q = 0; q < 4; q++) for (let i = 0; i < 10; i++) { const u = -39.6 + i * 8.8, [x, z] = [[u, -39.6], [39.6, u], [-u, 39.6], [-39.6, -u]][q]; if (i < 9) { far.lit.push([cy(.34, .5, .7, 6, x, -.1, z), i % 2 ? S7.sail : 0xd8433a], [cy(.05, .3, .5, 6, x, .6, z), 0xd8433a]); far.lit.push([beam([x, .15, z], [[u + 8.8, .15, -39.6], [39.6, .15, u + 8.8], [-u - 8.8, .15, 39.6], [-39.6, .15, -u - 8.8]][q], .07), S7.rope]); } }
    S.put(far); S.done();
    k.world.add(new THREE.Mesh(new THREE.SphereGeometry(9, 14, 10).translate(150, 52, -80), new THREE.MeshBasicMaterial({color: 0xfff0b8, fog: false})));
    // rowing boat between the bridges and the bows
    const boat = new THREE.Mesh(merged([[LowPoly.chamferBoxGeo(4, .8, 4, 1).translate(0, .4, 0), S7.wale], [flat(3, 3, 0, .81, 0), S7.deck], [bx(4.1, .16, 4.1, 0, .5), S7.gold], [beam([-2, .6, 0], [-4, -.6, .6], .14), S7.plank], [beam([2, .6, 0], [4, -.6, .6], .14), S7.plank]]), LowPoly.flatVertexMat());
    k.addMover(4, 4, .8, (t, o) => o.set(Math.sin(t * .45) * 8, 2.6 + Math.sin(t * 1.4) * .12, -28), S7.gold, null, boat);
    k.spawns.push([2.6, 2.6, 2.5]); k.rare(-2.6, 2.6);
    k.hill({x: 0, z: 0, w: 8, d: 8, top: 2.5, ap: new THREE.Vector3(0, 0, 12)});
    k.signs(() => []);
  }

  const cover = (wall, crates) => ({mid: [-9.2, 9.2, 6], wall, pillar: [2.2, 9], crates, keep: [[11, 0, 3]], lane: {w: 4, d: 4, y: 4.2, at: ride}});
  const CR = [[8, 24, 2], [-8, -24, 2], [24, -8, 2], [-24, 8, 2]];
  return [
    {name: 'Theme Park', indoor: false, build: themePark, cover: cover([8, 1.6, 1.4], CR), note: 'Ride the coaster cart, run into the clown mouth'},
    {name: 'Haunted House', indoor: true, dark: true, build: hauntedHouse, cover: cover([8, 1.2, 1.6], CR), portals: [[39.2, 12, -1, 0, 0], [-39.2, -12, 1, 0, 0]], note: 'Always dark. Paintings are portals, carpet flies'},
    {name: 'Pirate Ships', indoor: false, build: pirateShips, note: 'Cannon shoots you to the other ship. Try Capture the flag'}
  ];
})();

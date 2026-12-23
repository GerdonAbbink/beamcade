// Draft maps for the test lab. Not part of the real game: lab/build.mjs puts them in a copy of index.html.
// A draft gets `k`, the game's own building blocks (see labKit in build.mjs). Hitboxes come from k.solid(), k.ramp() and k.layout(); the rest is looks.
// k.ice() makes a floor spot or a ramp slippery, k.gear() makes a round floor turn and carry who stands on it.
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
  function base(k, legs, ownMiddle) {
    if (!ownMiddle) k.solid(0, 0, 12, 12, 0, 2.5);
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

  // ================= Arcade Hall =================
  // You are tiny, between giant arcade machines. Buttons are jump pads, screens are portals.
  const A = {dark: 0x1d1733, body: 0x2c2350, floor: 0x3a2a66, pink: 0xff3f9e, cyan: 0x2fd9ff, yellow: 0xffd23c, green: 0x5dff8a, orange: 0xff8a2f, purple: 0x9a5cff, white: 0xf4f0ff, screen: 0x10204a, gold: 0xe8b23a, steel: 0x8f8ab0};
  // own little pixel figures, X = lit
  const PIX = [['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..', '...XX...'], ['X......X', 'XXXXXXXX', 'X.XXXX.X', 'XXXXXXXX', 'XXX..XXX', '.XXXXXX.'], ['.XXXXXX.', 'X......X', 'X.X..X.X', 'X......X', 'X.XXXX.X', '.XXXXXX.'], ['....X...', '...XXX..', '...XXX..', '.XXXXXXX', 'XXXXXXXX', 'XX.XX.XX']];
  function pixels(i, s, c, x, y, z, ry = 0) { // each row of lit pixels is one flat strip
    const out = [], rows = PIX[i % PIX.length];
    rows.forEach((row, r) => { for (const m of row.matchAll(/X+/g)) out.push([face(m[0].length * s, s, (m.index + m[0].length / 2 - row.length / 2) * s, (rows.length / 2 - r - .5) * s, 0).translate(x, y, z).rotateY(ry), c]); });
    return out;
  }
  function arcCabinet(S, h, c, n) { // a tower: a machine with a screen on all four sides
    const m = {lit: [[bx(S, h - .02, S), A.body], [bx(S + .14, .4, S + .14), A.dark], [flat(S - .5, S - .5, 0, h + .012, 0), c], [flat(S - 1.3, S - 1.3, 0, h + .024, 0), A.body]], glow: []};
    const top = Math.min(1, h * .2), sh = h - top - 1.1, s = Math.min(sh / 7.5, (S - 2.4) / 9);
    for (let q = 0; q < 4; q++) {
      const r = q * PI / 2, on = (list, g, col) => list.push([g.rotateY(r), col]);
      on(m.glow, face(S - .7, top * .7, 0, h - top * .55, S / 2 + .03), c);
      on(m.lit, face(S - 1.6, sh, 0, .8 + sh / 2, S / 2 + .03), A.screen);
      for (const e of [-1, 1]) on(m.glow, face(.14, h - .5, e * (S / 2 - .3), h / 2 + .1, S / 2 + .04), c);
      m.glow.push(...pixels(n + q, s, [A.green, A.yellow, A.pink, A.cyan][(n + q) % 4], 0, .8 + sh / 2, S / 2 + .06, r));
    }
    return m;
  }
  function arcGiant(i) { // a machine in the wall, 13 wide and 15 high
    const c = [A.pink, A.cyan, A.orange, A.green, A.purple, A.yellow][i % 6];
    return {
      lit: [[bx(12.6, 15, .5, 0, 0, -.35), A.body], [face(9.6, 6, 0, 8.4, 0), A.screen], [bx(11.4, .5, .9, 0, 4.2, .2), A.dark], [bx(11.4, .5, .9, 0, 11.7, .2), A.dark], [face(2.6, 2.4, 0, 1.9, -.05), A.dark], [bx(.4, .7, .15, -.6, 2, 0), A.steel], [bx(.4, .7, .15, .6, 2, 0), A.steel]],
      glow: [[face(10.8, 2, 0, 13.3, -.05), c], ...[-6, 6].map(x => [face(.25, 14.4, x, 7.4, -.05), c]), ...pixels(i, .62, [A.green, A.yellow, A.white, A.pink][i % 4], 0, 8.6, .04), ...[-3.6, -2.4, -1.2].map((x, j) => [ball(.3, x, 4.9, .25, 0), [A.pink, A.yellow, A.green][j]])]
    };
  }
  function arcPanel() { // the middle: a control panel with a big stick and buttons
    const m = {lit: [[LowPoly.chamferBoxGeo(12, 2.5, 12, .8).translate(0, 1.25, 0), A.body], [flat(10.4, 10.4, 0, 2.512, 0), A.dark], [cy(1.3, 1.7, .5, 12, 0, 2.5), A.steel], [cy(.3, .3, 3.4, 8, 0, 3), A.white], [ball(1.15, 0, 6.8, 0, 2), A.pink]], glow: []};
    for (let q = 0; q < 4; q++) { m.glow.push([face(10.4, .18, 0, 2.2, 6.02).rotateY(q * PI / 2), q % 2 ? A.cyan : A.pink]); m.lit.push(...pixels(q, .28, A.purple, 0, 1.1, 6.03, q * PI / 2)); }
    [[-3.6, 3.6, A.yellow], [3.6, 3.6, A.green], [-3.6, -3.6, A.cyan], [3.6, -3.6, A.orange]].forEach(([x, z, c]) => { m.lit.push([new THREE.RingGeometry(1.1, 1.4, 16).rotateX(-PI / 2).translate(x, 2.524, z), A.white]); m.glow.push([disc(1.1, 16, x, 2.524, z), c]); });
    for (const s of [1, -1]) for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = s * (6 + .8 * i - .4); m.lit.push([bx(.8, h, 4, x), i % 2 ? A.purple : A.body]); m.glow.push([flat(.1, 3.6, x + s * .3, h + .012, 0), A.cyan]); }
    return m;
  }
  function arcCartridge(c, n) { // a game cartridge lying down, 6 x 6, y is its top
    const m = {lit: [[LowPoly.chamferBoxGeo(6, 2, 6, .3).translate(0, 1, 0), A.steel], [flat(4.6, 3.6, 0, 2.012, .6), c], [flat(4.6, .25, 0, 2.012, -1.7), A.dark], [flat(4.6, .25, 0, 2.012, -2.2), A.dark]], glow: []};
    for (const p of pixels(n, .4, A.white, 0, 0, 0)) m.glow.push([p[0].rotateX(-PI / 2).translate(0, 2.03, .6), p[1]]);
    return m;
  }
  function arcDeck(c, n) { // high deck: a cartridge on cables
    const m = {lit: [[bx(6, .5, 6, 0, 5.5), A.body], [flat(5.4, 5.4, 0, 6.012, 0), c]], glow: []};
    for (const p of pixels(n, .5, A.dark, 0, 0, 0)) m.lit.push([p[0].rotateX(-PI / 2).translate(0, 6.03, 0), p[1]]);
    for (let q = 0; q < 4; q++) m.glow.push([face(5.6, .16, 0, 5.75, 3.02).rotateY(q * PI / 2), c]);
    for (const x of [-2.8, 2.8]) for (const z of [-2.8, 2.8]) m.lit.push([bx(.1, 11, .1, x, 6, z), A.steel]);
    return m;
  }
  function arcHockey() { // side deck 5 x 12 x 3.5: air hockey table
    const m = {lit: [[bx(4.6, 2.4, 11.6), A.dark], [LowPoly.chamferBoxGeo(5, 1.1, 12, .3).translate(0, 2.94, 0), A.purple], [flat(4.2, 11.2, 0, 3.512, 0), A.white], [flat(4.2, .16, 0, 3.524, 0), A.pink], [new THREE.RingGeometry(1, 1.16, 18).rotateX(-PI / 2).translate(0, 3.524, 0), A.pink]], glow: []};
    for (const s of [1, -1]) { m.lit.push([flat(1.8, .5, 0, 3.524, s * 5.3), A.dark]); m.glow.push([face(11, .2, 0, 2.7, 2.52).rotateY(s * PI / 2), A.cyan], [face(4, .2, 0, 2.7, 6.02).rotateY(s > 0 ? 0 : PI), A.cyan]); }
    return m;
  }
  function arcPadCover() { // cover 8 x 1.6 x 1.4: a game controller
    const m = {lit: [[LowPoly.chamferBoxGeo(8, 1.4, 1.6, .35).translate(0, .7, 0), A.steel], [flat(1.5, .45, -2.6, 1.412, 0), A.dark], [flat(.45, 1.2, -2.6, 1.414, 0), A.dark], [bx(1.8, .5, 1.64, 0, .5), A.dark]], glow: []};
    [A.pink, A.yellow, A.green].forEach((c, i) => m.glow.push([disc(.3, 10, 1.7 + i * .8, 1.415, 0), c]));
    for (const s of [0, PI]) m.glow.push([face(1.4, .14, 0, .75, .84).rotateY(s), A.cyan]);
    return m;
  }
  function arcCoins(i) { // pillar 2.2 x 9: a stack of coins
    const m = {lit: []}; for (let j = 0; j < 12; j++) m.lit.push([new THREE.CylinderGeometry(1.08, 1.08, .7, 10).translate(Math.sin(j * 2.4 + i) * .06, .375 + j * .75, Math.cos(j * 1.7 + i) * .06), j % 2 ? A.gold : 0xc98d22]);
    m.lit.push([new THREE.RingGeometry(.6, .75, 10).rotateX(-PI / 2).translate(0, 9.01, 0), 0xc98d22]); return m;
  }
  function arcDie(c) { // crate 2 x 2 x 2: a die
    const m = {lit: [[LowPoly.chamferBoxGeo(2, 2, 2, .2).translate(0, 1, 0), c]]}, dots = [[[0, 0]], [[-.45, .45], [.45, -.45]], [[-.5, .5], [0, 0], [.5, -.5]], [[-.45, .45], [.45, .45], [-.45, -.45], [.45, -.45]]];
    dots.forEach((d, q) => d.forEach(([x, y]) => m.lit.push([new THREE.CircleGeometry(.2, 8).translate(x, 1 + y, 1.012).rotateY(q * PI / 2), A.white])));
    for (const x of [-.5, .5]) for (const z of [-.5, 0, .5]) m.lit.push([disc(.2, 8, x, 2.012, z), A.white]);
    return m;
  }
  function arcScreen(c) { // the portal is the screen of a machine
    const m = {lit: [[bx(5, .7, .5, 0, 3.6), A.dark], [bx(5, .22, .5), A.dark]], glow: [[face(4.6, 1, 0, 4.9, .1), c], [new THREE.TorusGeometry(1.56, .07, 5, 20).translate(0, 1.75, 0), c]]};
    for (const s of [-1, 1]) { m.lit.push([bx(.7, 5.6, .5, s * 2.5), A.body]); m.glow.push([face(.16, 5.2, s * 2.5, 2.8, .27), c]); }
    m.lit.push([bx(5.7, .3, .6, 0, 5.5), A.dark], ...pixels(1, .13, A.dark, -1.2, 4.9, .13), ...pixels(0, .13, A.dark, 0, 4.9, .13), ...pixels(1, .13, A.dark, 1.2, 4.9, .13));
    return m;
  }
  function arcadeHall(k) {
    light(k, 0x1a1036, 60, 170, 0xe8dcff, 0x7a5aa8, .82, 0xffe0f4, .42, [14, 40, 20]);
    k.floor(A.floor); outerWalls(k, 15);
    const S = stage(k), cols = [A.pink, A.cyan, A.orange, A.green, A.yellow], extras = [];
    k.layout({cols, tow: cols, mesa: 11.5, towerModel: true, rampModel: true, mesaModel: true, p1: A.pink, p2: A.cyan, extra: (x, z, c) => { k.solid(x, z, 5.2, 5.2, 0, 2.2); extras.push([x, z, c]); }});
    base(k, false); k.solid(0, 0, .7, .7, 2.5, 3.2); k.solid(0, 0, 2, 2, 5.7, 2.2);
    const {walls, pillars, crates} = k.shuffled();
    // carpet: big soft shapes, all flat
    const carpet = {lit: []};
    for (let i = 0; i < 46; i++) { const a = i * 2.399, r = 5.6 * Math.sqrt(i), x = Math.cos(a) * r, z = Math.sin(a) * r, c = [0x5a3aa0, 0x2f5f9a, 0x8a2f78][i % 3]; carpet.lit.push([(i % 2 ? disc(1.5, 3, 0, 0, 0) : new THREE.RingGeometry(.9, 1.4, 12).rotateX(-PI / 2)).rotateY(i).translate(x, .01, z), c]); }
    S.put(carpet); S.put(arcPanel());
    for (const t of k.towers) { S.put(arcCabinet(t.S, t.h, cols[t.i], t.i), t.x, 0, t.z); if (t.look) S.put({lit: [[LowPoly.chamferBoxGeo(3, 1.2, 3, .15).translate(0, .6, 0), cols[(t.i + 1) % 4]], ...pixels(t.i, .28, A.white, 0, .6, 1.52), ...pixels(t.i, .28, A.white, 0, .6, 1.52, PI)]}, t.x + t.sx * (t.S / 2 - 1.5), t.h, t.z + t.sz * (t.S / 2 - 1.5)); }
    for (const s of [1, -1]) { S.put(arcCartridge(s > 0 ? A.orange : A.cyan, s + 1), 11.5 * s, 0, 11.5 * s); S.put({lit: [[LowPoly.chamferBoxGeo(2, 1.2, 2, .15).translate(0, .6, 0), A.purple]]}, 11.5 * s, 0, 7.5 * s); S.put(arcDeck(s > 0 ? A.pink : A.green, s + 2), -16 * s, 0, 16 * s); S.put(arcHockey(), 30 * s, 0, 0); }
    walls.forEach(([x, z, w, d]) => { k.solid(x, z, w, d, 0, 1.4); S.put(arcPadCover(), x, 0, z, w > d ? 0 : PI / 2); });
    pillars.forEach(([x, z], i) => { k.solid(x, z, 2.2, 2.2, 0, 9); S.put(arcCoins(i), x, 0, z); });
    crates.forEach(([x, z], i) => { k.solid(x, z, 2, 2, 0, 2); S.put(arcDie([0xe23b5a, 0x2f7fe0][i % 2]), x, 0, z); });
    for (const [x, z, c] of extras) { S.put({lit: [[bx(5.2, .6, 5.2), A.dark]]}, x, 0, z); S.put({lit: [[LowPoly.chamferBoxGeo(5, 1.6, 5, .3).translate(0, 1.4, 0), c]], glow: pixels(3, .45, A.white, 0, 0, 0).map(([g, col]) => [g.rotateX(-PI / 2).translate(0, 2.215, 0), col])}, x, 0, z); }
    S.ramps(A.body, A.yellow, true);
    for (const p of k.portals) S.put(arcScreen(p.col), p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    // every jump pad is a big button
    for (const p of k.pads) S.put({lit: [[new THREE.RingGeometry(1.55, 1.95, 20).rotateX(-PI / 2).translate(0, .02, 0), A.white], [new THREE.RingGeometry(1.95, 2.15, 20).rotateX(-PI / 2).translate(0, .018, 0), A.dark]]}, p.x, p.y || 0, p.z);
    for (let q = 0; q < 4; q++) {
      const c = Math.cos(q * PI / 2), s = Math.sin(q * PI / 2);
      S.put({lit: [[bx(84, 15, .3, 0, 0, -41), A.dark]]}, 0, 0, 0, q * PI / 2);
      for (let i = 0; i < 6; i++) { const u = (i - 2.5) * 13.3; S.put(arcGiant(q * 2 + i), u * c - 40.1 * s, 0, -u * s - 40.1 * c, q * PI / 2); }
    }
    S.done();
    // a claw carries a prize box round the middle
    const claw = new THREE.Group(), prize = [[bx(4, .7, 4), A.pink], [flat(3.4, 3.4, 0, .712, 0), A.white], [bx(4.04, .7, .6), A.yellow], [bx(.6, .7, 4.04), A.yellow], [bx(.14, 14, .14, 0, 3.6), A.steel], [cy(.5, .8, .7, 8, 0, 3.3), A.steel]];
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) prize.push([beam([x * .4, 3.5, z * .4], [x * 2.15, 2.6, z * 2.15], .16), A.steel], [beam([x * 2.15, 2.6, z * 2.15], [x * 2, .2, z * 2], .16), A.steel]);
    claw.add(new THREE.Mesh(merged(prize), LowPoly.flatVertexMat({side: THREE.DoubleSide})));
    k.addMover(4, 4, .7, onRide(5.4), A.pink, null, claw);
    k.spawns.push([3.6, 1, 2.5]); k.rare(3.6, -3.6);
    k.hill({x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: new THREE.Vector3(11, 0, 0)});
    k.signs(() => []);
  }

  // ================= Ice Cave =================
  // Blue ice is slippery (k.ice), white snow is not. A long slide of ice runs down from each high deck.
  const I = {ice: 0x74b9d6, deep: 0x3f8fbc, pale: 0xb4dcea, snow: 0xc3d1dc, shade: 0xa3b8c9, rock: 0x4a5f86, dark: 0x33466a, crystal: 0x7df0ff, violet: 0xb59aff, wood: 0x8a6248, orange: 0xffa23a, coal: 0x1e2838};
  // a pile of snow or ice: chamfered block with a snow cap that hangs over a little
  const capped = (w, h, d, c, cut = .4) => [[LowPoly.chamferBoxGeo(w, h - .3, d, cut).translate(0, (h - .3) / 2, 0), c], [LowPoly.chamferBoxGeo(w + .1, .34, d + .1, cut).translate(0, h - .17, 0), I.snow]];
  function iceShine(w, h, d) { // light streaks on the four sides, so it reads as ice
    const out = []; for (let q = 0; q < 4; q++) { const W = q % 2 ? d : w, D = q % 2 ? w : d; for (const [u, l] of [[-.25, .55], [-.1, .35], [.28, .45]]) { const g = new THREE.PlaneGeometry(.16, h * l).rotateZ(-.45).translate(u * W, h * .48, D / 2 + .015); out.push([g.rotateY(q * PI / 2), I.pale]); } }
    return out;
  }
  function icicles(list, x0, x1, z, y, n, len) { for (let i = 0; i < n; i++) { const l = len * (.45 + (i * 7 % 5) / 7); list.push([new THREE.ConeGeometry(.16 + l * .06, l, 4, 1, true).rotateX(PI).translate(x0 + (i + .5) / n * (x1 - x0), y - l / 2, z), i % 2 ? I.pale : I.ice]); } }
  const crystal = (h, c) => ({glow: [[new THREE.OctahedronGeometry(1).scale(h * .2, h * .5, h * .2).translate(0, h * .45, 0), c], [new THREE.OctahedronGeometry(1).scale(h * .13, h * .34, h * .13).rotateZ(-.5).translate(h * .24, h * .27, 0), c], [new THREE.OctahedronGeometry(1).scale(h * .12, h * .3, h * .12).rotateZ(.55).rotateY(.8).translate(-h * .2, h * .23, h * .1), c]]});
  function caveSlide(r) { // smooth ice with a snow edge on both sides
    const L = Math.abs(r.a1 - r.a0), W = r.c1 - r.c0, tilt = Math.atan2(r.h, L), len = Math.hypot(L, r.h), sh = new THREE.Shape([[0, 0], [L, 0], [L, r.h]].map(p => new THREE.Vector2(...p)));
    const strip = (w, z, o, l = len, u = 0) => new THREE.PlaneGeometry(l, w).rotateX(-PI / 2).translate(u, 0, 0).rotateZ(tilt).translate(L / 2 - Math.sin(tilt) * o, r.h / 2 + Math.cos(tilt) * o, z);
    const lit = [[new THREE.ExtrudeGeometry(sh, {depth: W, bevelEnabled: false}).translate(0, 0, -W / 2), I.ice], [strip(.3, W / 2 - .15, .02), I.snow], [strip(.3, .15 - W / 2, .02), I.snow]];
    [[-1.1, 5, -4], [.6, 7, 1], [-.3, 4, 5.5], [1.2, 3, -6]].forEach(([z, l, u]) => lit.push([strip(.1, z, .02, l, u), I.snow]));
    return {lit};
  }
  function iceCave(k) {
    light(k, 0x1c3a5e, 45, 150, 0xe4f6ff, 0x86a6cc, .8, 0xffffff, .42, [-16, 40, 18]);
    k.floor(0xaebfcd); outerWalls(k, 16);
    const S = stage(k), cols = [0x37c8ff, 0x8a7bff, 0x2fe0c0, 0xff7fc0, 0xffd23c], extras = [], slides = [];
    k.layout({cols, tow: cols, mesa: 11.5, towerModel: true, rampModel: true, mesaModel: true, p1: 0x7df0ff, p2: 0xb59aff, extra: (x, z) => { k.solid(x, z, 5.2, 5.2, 0, 2.4); extras.push([x, z]); }});
    base(k, false); k.solid(0, 0, 2, 2, 2.5, 2.6);
    const normal = k.ramps.length;
    for (const s of [1, -1]) { k.ramp('x', 5 * s, -13 * s, s * 16.5 - 2, s * 16.5 + 2, 6); slides.push(k.ramps[k.ramps.length - 1]); }
    // where it is slippery: the frozen lake round the middle, the middle itself, two ponds and the slides
    const ponds = [[0, 0, 13.5], [24, -13, 5], [-24, 13, 5], [0, 31, 6.5], [0, -31, 6.5]];
    ponds.forEach(([x, z, r]) => k.ice({x, z, r, y: 0})); k.ice({x: 0, z: 0, r: 5.4, y: 2.5}); slides.forEach(ramp => k.ice({ramp}));
    const {walls, pillars, crates} = k.shuffled(), rnd = (i, n) => (Math.sin(i * 12.9898 + n * 78.233) * 43758.5453 % 1 + 1) % 1;
    const blob = (r, n, x, y, z, seed, wob) => { const g = disc(r, n, 0, 0, 0), p = g.attributes.position; for (let i = 1; i < p.count; i++) { const f = 1 + (rnd(i % n, seed) - .5) * wob; p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } const e = p.count - 1; p.setXYZ(e, p.getX(1), 0, p.getZ(1)); return g.translate(x, y, z); };
    const ground = {lit: []};
    ponds.forEach(([x, z, r], i) => { ground.lit.push([blob(r + .7, 22, x, .008, z, i, .06), I.shade], [blob(r, 22, x, .014, z, i, .04), I.ice], [blob(r * .72, 16, x, .02, z, i + 9, .2), I.deep]); for (let j = 0; j < 5; j++) { const a = rnd(j, i) * 6.3, d = rnd(j, i + 5) * r * .7; ground.lit.push([flat(1 + rnd(j, 3) * 2.4, .08, 0, 0, 0).rotateY(a).translate(x + Math.cos(a * 3) * d, .027, z + Math.sin(a * 3) * d), I.pale]); } });
    S.put(ground);
    const mid = {lit: [...capped(12, 2.5, 12, I.deep, 1), ...iceShine(12, 2.2, 12), [disc(5.4, 20, 0, 2.512, 0), I.ice], [disc(3.8, 14, 0, 2.52, 0), I.deep]], glow: []};
    for (const s of [1, -1]) for (let i = 1; i <= 4; i++) mid.lit.push([bx(.8, 2.5 - .5 * i, 4, s * (6 + .8 * i - .4)), i % 2 ? I.snow : I.shade]);
    S.put(mid); S.put(crystal(4.2, I.crystal), 0, 2.4, 0);
    for (const t of k.towers) { S.put({lit: [...capped(t.S, t.h, t.S, [I.deep, 0x5f8fd0, 0x4fb0c0, 0x6a86c8][t.i], .7), ...iceShine(t.S, t.h, t.S)]}, t.x, 0, t.z); if (t.look) S.put({lit: capped(3, 1.2, 3, I.ice, .3)}, t.x + t.sx * (t.S / 2 - 1.5), t.h, t.z + t.sz * (t.S / 2 - 1.5)); }
    for (const s of [1, -1]) {
      S.put({lit: [...capped(6, 2, 6, I.rock, .5)]}, 11.5 * s, 0, 11.5 * s); S.put({lit: capped(2, 1.2, 2, I.ice, .25)}, 11.5 * s, 0, 7.5 * s);
      const deck = {lit: [[LowPoly.chamferBoxGeo(6, .5, 6, .5).translate(0, 5.75, 0), I.snow], [new THREE.ConeGeometry(3.4, 3, 6, 1).rotateX(PI).translate(0, 4.05, 0).scale(1, 1, 1), I.ice]].slice(0, 1)};
      for (let q = 0; q < 4; q++) { const l = []; icicles(l, -2.7, 2.7, 2.7, 5.55, 7, 1.1); for (const [g, c] of l) deck.lit.push([g.rotateY(q * PI / 2), c]); }
      for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) deck.lit.push([bx(.12, 11, .12, x, 6, z), I.wood]);
      S.put(deck, -16 * s, 0, 16 * s);
      const shelf = {lit: [...capped(5, 3.5, 12, I.deep, .6), ...iceShine(5, 3.2, 12)]};
      for (const q of [1, -1]) { const l = []; icicles(l, -5, 5, 2.56, 3.2, 11, .8); for (const [g, c] of l) shelf.lit.push([g.rotateY(q * PI / 2), c]); // a fish frozen in the ice
        for (const z of [-2.6, 2.6]) shelf.lit.push([new THREE.CircleGeometry(.7, 7).scale(1.4, .7, 1).translate(z, 1.3, 2.53).rotateY(q * PI / 2), I.orange], [new THREE.CircleGeometry(.55, 3).translate(z - 1.15, 1.3, 2.53).rotateY(q * PI / 2), I.orange], [new THREE.CircleGeometry(.1, 5).translate(z + .55, 1.42, 2.55).rotateY(q * PI / 2), I.coal]); }
      S.put(shelf, 30 * s, 0, 0);
    }
    for (const [x, z] of extras) { // igloo
      const m = {lit: [[LowPoly.chamferBoxGeo(5.2, 1.5, 5.2, 1.2).translate(0, .75, 0), I.snow], [LowPoly.chamferBoxGeo(4.9, 1.2, 4.9, 1.4).translate(0, 1.8, 0), I.shade]], glow: []};
      for (let q = 0; q < 4; q++) m.lit.push([new THREE.CircleGeometry(.95, 10, 0, PI).scale(1, 1.3, 1).translate(0, .02, 2.63).rotateY(q * PI / 2), I.coal], [new THREE.RingGeometry(.95, 1.25, 10, 1, 0, PI).scale(1, 1.3, 1).translate(0, .02, 2.64).rotateY(q * PI / 2), I.ice]);
      S.put(m, x, 0, z);
    }
    walls.forEach(([x, z, w, d], n) => { // snow fort wall
      k.solid(x, z, w, d, 0, 1.4); const m = {lit: [[bx(7.9, 1, 1.5), I.shade]]};
      for (let i = 0; i < 5; i++) m.lit.push([LowPoly.chamferBoxGeo(1.56, .7, 1.6, .15).translate((i - 2) * 1.6, .35, 0), i % 2 ? I.snow : I.shade], [LowPoly.chamferBoxGeo(1.56, .7, 1.6, .15).translate((i - 2) * 1.6, 1.05, 0), i % 2 ? I.shade : I.snow]);
      S.put(m, x, 0, z, w > d ? 0 : PI / 2);
    });
    pillars.forEach(([x, z], i) => { k.solid(x, z, 2.2, 2.2, 0, 9); S.put({lit: [[cy(.75, 1.15, 3.6, 7), I.ice], [cy(.75, .75, 2, 7, 0, 3.6), I.pale], [cy(1.2, .75, 3.6, 7, 0, 5.6), I.ice], [cy(1.9, 1.2, 7, 7, 0, 9.2), I.deep], [cy(1.2, 1.35, .4, 7), I.snow]]}, x, 0, z, i); });
    crates.forEach(([x, z], i) => { k.solid(x, z, 2, 2, 0, 2); S.put({lit: [...capped(2, 2, 2, I.ice, .2), ...iceShine(2, 1.7, 2)]}, x, 0, z); });
    const all = k.ramps.splice(normal, 2); S.ramps(I.snow, I.deep); k.ramps.push(...all); for (const r of slides) S.put(caveSlide(r), r.a0, 0, (r.c0 + r.c1) / 2, r.a1 > r.a0 ? 0 : PI);
    for (const p of k.portals) { // arch of ice blocks round the portal
      const m = {lit: [], glow: [[new THREE.TorusGeometry(1.56, .07, 5, 20).translate(0, 1.75, 0), p.col]]};
      for (let i = 0; i < 9; i++) { const a = -.5 + i / 8 * (PI + 1); m.lit.push([bx(.9, .85, .7, 0, -.42).rotateZ(a - PI / 2).translate(Math.cos(a) * 2.05, 1.75 + Math.sin(a) * 2.05, 0), i % 2 ? I.pale : I.ice]); }
      S.put(m, p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    }
    // cave walls and roof: rough rock behind the real wall, with crystals and a ledge for the penguins
    for (let q = 0; q < 4; q++) {
      const g = new THREE.PlaneGeometry(86, 20, 18, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x + (Math.abs(x) < 42 ? rnd(i, q) * 2.4 - 1.2 : 0), y, Math.abs(x) < 42 ? -rnd(i, q + 4) * 2.2 : -1); }
      const m = {lit: [[g.translate(0, 9.6, -40), I.rock], [bx(80, .6, .7, 0, 0, -40.1), I.snow], [bx(26, .5, 1.6, q % 2 ? 0 : -12, 6.4, -40.6), I.snow]], glow: []}; icicles(m.lit, -40, 40, -40.6, 17, 26, 4.5);
      S.put(m, 0, 0, 0, q * PI / 2);
      for (const [u, y, h, c] of [[-32, 2.6, 4.4, I.crystal], [-20, 10.5, 3.4, I.violet], [14, 9, 4, I.crystal], [24, 1.6, 3.6, I.violet], [34, 8.5, 3.4, I.crystal]]) { const co = Math.cos(q * PI / 2), si = Math.sin(q * PI / 2); S.put(crystal(h, c), u * co - 40.8 * si, y, -u * si - 40.8 * co, q * PI / 2); }
    }
    const roof = new THREE.PlaneGeometry(90, 90, 14, 14), rp = roof.attributes.position; for (let i = 0; i < rp.count; i++) rp.setZ(i, -rnd(i, 2) * 3.4); roof.rotateX(PI / 2).translate(0, 17, 0);
    const top = {lit: [[roof, I.dark]]}; for (let i = 0; i < 26; i++) { const l = 2 + rnd(i, 7) * 3.5; top.lit.push([new THREE.ConeGeometry(.5 + l * .1, l, 5, 1, true).rotateX(PI).translate((rnd(i, 8) - .5) * 70, 17.6 - l / 2, (rnd(i, 9) - .5) * 70), i % 2 ? I.ice : I.rock]); }
    S.put(top); S.done();
    // penguins on the ledges, up high so nobody takes them for a player
    moving(k, [[ball(.5, 0, .55, 0).scale(1, 1.25, .95), I.coal], [ball(.4, 0, .5, .16).scale(1, 1.2, 1), I.snow], [ball(.32, 0, 1.4, 0), I.coal], [new THREE.ConeGeometry(.1, .3, 4).rotateX(PI / 2).translate(0, 1.38, .4), I.orange], [bx(.1, .6, .3, .5, .4), I.coal], [bx(.1, .6, .3, -.5, .4), I.coal], [bx(.6, .08, .4, 0, 0, .15), I.orange]], 10,
      (t, m, i) => { const q = i % 4, u = (q % 2 ? 0 : -12) + [-9, 0, 8][Math.floor(i / 4)] + Math.sin(t * .5 + i * 2) * 1.6, c = Math.cos(q * PI / 2), s = Math.sin(q * PI / 2); m.makeRotationFromEuler(new THREE.Euler(0, q * PI / 2 + Math.cos(t * .5 + i * 2) * 1.1, Math.sin(t * 7 + i) * .09)).setPosition(u * c - 40.3 * s, 6.92, -u * s - 40.3 * c); });
    const floe = new THREE.Mesh(merged([[LowPoly.chamferBoxGeo(4, .4, 4, .7).translate(0, .5, 0), I.snow], [LowPoly.chamferBoxGeo(3.7, .5, 3.7, .7).translate(0, .25, 0), I.ice]]), LowPoly.flatVertexMat());
    k.addMover(4, 4, .7, onRide(5.4), I.ice, null, floe);
    k.spawns.push([3.6, 3.6, 2.5]); k.rare(3.4, -3.4);
    k.hill({x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: new THREE.Vector3(11, 0, 0)});
    k.signs(() => []);
  }

  // ================= Clock Tower =================
  // Gears turn and carry you along (k.gear). A big pendulum swings from one high deck to the other.
  const C = {brick: 0x8a6250, brick2: 0x79533f, wood: 0x6b4630, plank: 0x94683f, dark: 0x3b2c2a, brass: 0xd9a441, brass2: 0xa87628, copper: 0xc06a3c, steel: 0x8d97a3, face: 0xfff0cc, ink: 0x2c2530, red: 0xb23a34, teal: 0x2f8a86, light: 0xffdf9a};
  // flat gear, radius 1 up to the root of the teeth, height 1, standing on y 0
  function gearGeo(n) {
    const pts = []; for (let i = 0; i < n; i++) for (const [f, r] of [[0, 1], [.22, 1.1], [.5, 1.1], [.72, 1]]) { const a = (i + f) / n * PI * 2; pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
    return new THREE.ExtrudeGeometry(new THREE.Shape(pts), {depth: 1, bevelEnabled: false}).rotateX(-PI / 2);
  }
  const gearParts = o => { const out = [[gearGeo(18), C.brass2], [new THREE.RingGeometry(.8, .94, 24).rotateX(-PI / 2).translate(0, 1 + o * .8, 0), C.brass], [disc(.26, 12, 0, 1 + o * 1.2, 0), C.brass]]; for (let i = 0; i < 6; i++) out.push([flat(.58, .13, .52, 1 + o, 0).rotateY(i * PI / 3), C.brass]); return out; };
  function clockFace(r, list, glow, y, z, ry = 0) { // clock without hands
    const on = (l, g, c) => l.push([g.translate(0, y, z).rotateY(ry), c]);
    on(list, new THREE.CircleGeometry(r, 24), C.brass); on(glow, new THREE.CircleGeometry(r * .88, 24).translate(0, 0, .03), C.face);
    for (let i = 0; i < 12; i++) on(list, new THREE.PlaneGeometry(r * (i % 3 ? .05 : .09), r * (i % 3 ? .12 : .2)).translate(0, r * .74, .06).rotateZ(-i * PI / 6), C.ink);
  }
  const hands = (r, h, m, list, y, z, ry = 0) => { for (const [a, l, w] of [[h, .45, .09], [m, .68, .06]]) list.push([new THREE.PlaneGeometry(r * w, r * l).translate(0, r * l / 2 - r * .06, .09).rotateZ(-a).translate(0, y, z).rotateY(ry), C.ink]); };
  function clockBlock(S, h, n) { // tower: a wooden clock case with a face on all sides
    const m = {lit: [[bx(S, h - .02, S), C.wood], [bx(S + .2, .4, S + .2), C.dark], [bx(S + .16, .3, S + .16, 0, h - .31), C.brass], [flat(S - .5, S - .5, 0, h + .012, 0), C.plank]], glow: []}, r = Math.min((h - 1.1) / 2, S * .36);
    for (let q = 0; q < 4; q++) { clockFace(r, m.lit, m.glow, .45 + r + (h - 1.1 - 2 * r) / 2, S / 2 + .02, q * PI / 2); hands(r, n + q * 1.7, n * 2 + q, m.lit, .45 + r + (h - 1.1 - 2 * r) / 2, S / 2 + .02, q * PI / 2); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.lit.push([bx(.4, h - .3, .4, x * (S / 2 - .12), 0, z * (S / 2 - .12)), C.brass2]);
    for (let i = 1; i < S / 1.2; i++) m.lit.push([flat(.07, S - .6, i * 1.2 - S / 2, h + .02, 0), C.wood]);
    return m;
  }
  const clockCrate = (w, h, d) => ({lit: [[bx(w, h - .02, d), C.plank], [bx(w + .06, .22, d + .06), C.brass2], [bx(w + .06, .22, d + .06, 0, h - .23), C.brass2], [flat(w - .4, d - .4, 0, h + .012, 0), C.wood], ...[0, 1, 2, 3].map(q => { const W = q % 2 ? d : w, D = q % 2 ? w : d; return [beam([-W / 2 + .2, .25, D / 2 + .01], [W / 2 - .2, h - .25, D / 2 + .01], .12).rotateY(q * PI / 2), C.brass2]; })]});
  function clockHand() { // cover 8 x 1.6 x 1.4: a clock hand that fell down
    const lit = [[bx(5.2, 1.1, .8, -.6, .1), C.ink], [bx(5.2, .2, 1.2, -.6, 1.2), C.brass], [bx(5.2, .2, 1.2, -.6), C.brass], [cy(.8, .8, 1.4, 10, -3.2, 0), C.brass2], [cy(.35, .35, .02, 8, -3.2, 1.4), C.ink]];
    lit.push([new THREE.CylinderGeometry(1.15, 1.15, 1.4, 3).rotateY(PI / 2).scale(1.35, 1, .8).translate(2.45, .7, 0), C.brass2]);
    return {lit};
  }
  function clockWeight(i) { // pillar 2.2 x 9: a weight on a chain
    const c = i % 2 ? C.copper : C.brass, m = {lit: [[cy(1.1, .9, .5, 10), C.dark], [cy(.95, .95, 6.6, 10, 0, .5), c], [cy(1.1, 1.1, .4, 10, 0, 2), C.brass2], [cy(1.1, 1.1, .4, 10, 0, 5), C.brass2], [cy(.3, 1.05, 1.2, 10, 0, 7.1), C.brass2], [cy(.4, .4, .7, 8, 0, 8.3), C.dark]]};
    for (let j = 0; j < 9; j++) m.lit.push([bx(j % 2 ? .12 : .4, .9, j % 2 ? .4 : .12, 0, 9 + j * 1.05), C.steel]);
    return m;
  }
  function clockAlarm(c) { // crate 2 x 2 x 2: alarm clock
    const m = {lit: [[LowPoly.chamferBoxGeo(2, 1.6, 2, .35).translate(0, 1, 0), c], [bx(.3, .3, .3, -.7, 0, .7), C.dark], [bx(.3, .3, .3, .7, 0, .7), C.dark], [bx(.3, .3, .3, -.7, 0, -.7), C.dark], [bx(.3, .3, .3, .7, 0, -.7), C.dark], [cy(.3, .5, .25, 8, -.5, 1.75), C.brass], [cy(.3, .5, .25, 8, .5, 1.75), C.brass]], glow: []};
    for (let q = 0; q < 4; q++) { clockFace(.68, m.lit, m.glow, 1, 1.01, q * PI / 2); hands(.68, 1 + q, 3 + q * 2, m.lit, 1, 1.01, q * PI / 2); }
    return m;
  }
  function clockCuckoo(c) { // the portal is the door of a cuckoo clock
    const m = {lit: [[bx(5, .25, .5, 0, 3.55), C.brass], [new THREE.CylinderGeometry(3, 3, .5, 3).rotateX(PI / 2).scale(1.15, .62, 1).translate(0, 4.6, 0), C.wood]], glow: [[new THREE.TorusGeometry(1.56, .07, 5, 20).translate(0, 1.75, 0), c]]};
    for (const s of [-1, 1]) m.lit.push([bx(.6, 3.6, .5, s * 2.2), C.wood], [beam([s * 3.2, 3.5, 0], [0, 6.7, 0], .5), C.red], [bx(.9, .5, .3, s * 2.2, 1.5, .3), C.teal]);
    for (const s of [1, -1]) m.lit.push([new THREE.CircleGeometry(.62, 14).translate(0, 4.55, .27).rotateY(s > 0 ? 0 : PI), C.face], [bx(.08, .5, .02, 0, 4.5, s * .29), C.ink], [bx(.35, .08, .02, s * .15, 4.5, s * .29), C.ink]);
    return m;
  }
  function clockTower(k) {
    light(k, 0x2b2230, 50, 160, 0xfff0dc, 0x8a6a58, .84, 0xffd9a0, .46, [24, 38, -10]);
    k.floor(0xb08a62); outerWalls(k, 20);
    const S = stage(k), cols = [C.brass, C.teal, C.red, C.copper, C.brass], gears = [], extras = [];
    k.layout({cols, tow: cols, mesa: 11.5, towerModel: true, rampModel: true, mesaModel: true, p1: 0xffb347, p2: 0x5fe0d0, extra: (x, z) => extras.push([x, z])});
    // a gear: hitbox of three blocks close to a round shape (none for a gear in the floor), it turns and it carries you
    const gear = (x, z, r, bottom, top, speed) => { for (const [a, b] of top ? [[.92, .4], [.4, .92], [.72, .72]] : []) k.solid(x, z, 2 * r * a, 2 * r * b, bottom, top - bottom); k.gear({x, z, r: r * 1.02, y: top, speed}); gears.push({x, z, r, y: top ? bottom : .012, h: top ? top - bottom : .008, speed}); };
    base(k, false, true); gear(0, 0, 6.5, 0, 2.5, .32); k.solid(0, 0, 1.6, 1.6, 2.5, .9);
    for (const [x, z] of extras) { gear(x, z, 5, 0, 1.2, .45); gear(x, z, 3, 1.2, 2.4, -.7); }
    // big gears flat in the floor: no step, but they move your feet
    const low = [[0, 21, 6, .42], [0, -21, 6, .42], [21, 11, 3.8, -.7], [-21, -11, 3.8, -.7]]; low.forEach(([x, z, r, v]) => gear(x, z, r, 0, 0, v));
    const {walls, pillars, crates} = k.shuffled();
    const floor = {lit: [[disc(9.4, 28, 0, .012, 0), C.dark], [disc(9, 28, 0, .016, 0), 0x9a7650]]}; for (let i = -9; i <= 9; i++) floor.lit.push([flat(.09, 80, i * 4.2, .006, 0), 0x8f6c49]);
    for (const [x, z, r] of low) floor.lit.push([disc(r * 1.17, 28, x, .012, z), C.dark]);
    S.put(floor);
    const mid = {lit: [[cy(.75, .8, .9, 10, 0, 2.5), C.steel]]}; for (const s of [1, -1]) for (let i = 1; i <= 4; i++) mid.lit.push([bx(.8, 2.5 - .5 * i, 4, s * (6 + .8 * i - .4)), i % 2 ? C.plank : C.wood]);
    S.put(mid);
    for (const t of k.towers) { S.put(clockBlock(t.S, t.h, t.i), t.x, 0, t.z); if (t.look) S.put(clockCrate(3, 1.2, 3), t.x + t.sx * (t.S / 2 - 1.5), t.h, t.z + t.sz * (t.S / 2 - 1.5)); }
    for (const s of [1, -1]) {
      S.put(clockCrate(6, 2, 6), 11.5 * s, 0, 11.5 * s); S.put(clockCrate(2, 1.2, 2), 11.5 * s, 0, 7.5 * s);
      const pan = {lit: [[LowPoly.chamferBoxGeo(6, .5, 6, .6).translate(0, 5.75, 0), C.brass2], [disc(2.6, 20, 0, 6.012, 0), C.brass], [disc(1.9, 20, 0, 6.02, 0), C.brass2]]}; for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) pan.lit.push([beam([x, 6, z], [0, 19, 0], .12), C.steel]);
      S.put(pan, -16 * s, 0, 16 * s);
      const bench = clockCrate(5, 3.5, 12); for (const q of [1, -1]) for (const z of [-4, 0, 4]) { clockFace(1.15, bench.lit, bench.glow = bench.glow || [], 0, 0); for (const l of [bench.lit, bench.glow]) for (const p of l.slice(l === bench.lit ? -13 : -1)) p[0].translate(z, 1.75, 2.62).rotateY(q * PI / 2); const at = bench.lit.length; hands(1.15, z + 1, z * 2 + q, bench.lit, 0, 0); for (const p of bench.lit.slice(at)) p[0].translate(z, 1.75, 2.62).rotateY(q * PI / 2); }
      S.put(bench, 30 * s, 0, 0);
    }
    walls.forEach(([x, z, w, d]) => { k.solid(x, z, w, d, 0, 1.4); S.put(clockHand(), x, 0, z, w > d ? 0 : PI / 2); });
    pillars.forEach(([x, z], i) => { k.solid(x, z, 2.2, 2.2, 0, 9); S.put(clockWeight(i), x, 0, z); });
    crates.forEach(([x, z], i) => { k.solid(x, z, 2, 2, 0, 2); S.put(clockAlarm(i % 2 ? C.red : C.teal), x, 0, z); });
    S.ramps(C.plank, C.brass);
    for (const p of k.portals) S.put(clockCuckoo(p.col), p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    // brick walls with tall windows, and a giant clock at both ends
    for (let q = 0; q < 4; q++) {
      const m = {lit: [[bx(82, 20, .3, 0, 0, -40.15), C.brick], [bx(82, 1, .5, 0, 0, -40), C.dark], [bx(82, .5, .5, 0, 5.4, -40), C.wood], [bx(82, .8, .8, 0, 19.2, -40), C.wood]], glow: []};
      for (let r = 0; r < 9; r++) for (let i = 0; i < 9; i++) m.lit.push([face(2.2, .8, -36 + i * 9 + r * 37 % 7, 1.8 + r * 2, -39.98), C.brick2]);
      for (const u of q % 2 ? [-28, -14, 0, 14, 28] : [-28, 28]) { m.glow.push([face(4.6, 8, u, 11, -39.93), C.light], [new THREE.CircleGeometry(2.3, 10, 0, PI).translate(u, 15, -39.93), C.light]); m.lit.push([bx(.22, 10, .15, u, 7, -39.9), C.dark], [bx(4.6, .22, .15, u, 10, -39.9), C.dark], [bx(4.6, .22, .15, u, 13, -39.9), C.dark], [bx(5.6, .4, .5, u, 6.6, -39.9), C.wood]); }
      if (q % 2 === 0) clockFace(7, m.lit, m.glow, 12, -39.6);
      S.put(m, 0, 0, 0, q * PI / 2);
    }
    S.put({lit: [-26, 0, 26].flatMap(z => [[bx(82, 1, 1, 0, 19.4, z), C.wood], [bx(1, 1, 82, z, 20.4, 0), C.wood]])}); S.done();
    // gears you walk on and big ones on the walls: one mesh for the thick ones, one for those in the floor (o = how far the shiny parts lie above the plate)
    const onWall = [[-15.5, 14.5, 3.4, .5], [-18.8, 8.2, 2.9, -.6], [15.5, 9.5, 3.4, -.5], [19, 15.6, 2.9, .6]].flatMap(([x, y, r, v]) => [{x, y, z: -39.8, r, h: .5, speed: v, tilt: PI / 2}, {x: -x, y, z: 39.8, r, h: .5, speed: v, tilt: -PI / 2}]), show = gears.concat(onWall);
    const E = new THREE.Euler(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [set, o] of [[show.filter(g => g.h > .1), .012], [show.filter(g => g.h < .1), .8]]) moving(k, gearParts(o), set.length, (t, m, i) => { const g = set[i]; Q.setFromEuler(E.set(g.tilt || 0, 0, 0)).multiply(R.setFromAxisAngle(up, g.speed * t % (PI * 2))); m.compose(V.set(g.x, g.y, g.z), Q, W.set(g.r, g.h, g.r)); });
    // hands of the giant clocks
    moving(k, [[bx(.5, 1, .12, 0, -.12), C.ink], [new THREE.CircleGeometry(.6, 3, PI / 2).scale(1, .14, 1).translate(0, .82, .07), C.ink]], 4, (t, m, i) => { const far = i > 1, long = i % 2; m.compose(V.set(0, 12, far ? 39.4 : -39.4), Q.setFromEuler(E.set(0, far ? PI : 0, 0)).multiply(R.setFromAxisAngle(W.set(0, 0, 1), -t * (long ? .25 : .25 / 12) - 1)), W.set(long ? .7 : 1, long ? 5.4 : 3.6, 1)); });
    // the pendulum
    const bob = new THREE.Mesh(merged([[cy(2.2, 2.2, .7, 16), C.brass], [cy(2.35, 2.35, .3, 16, 0, .2), C.brass2], [disc(1.6, 16, 0, .712, 0), C.copper], [cy(.3, .5, .5, 8, 0, .7), C.steel]]), LowPoly.flatVertexMat());
    k.addMover(4, 4, .7, (t, o) => { const s = Math.sin(t * .55); return o.set(-10.5 * s, 5.15 + .9 * s * s, 10.5 * s); }, C.brass, null, bob);
    moving(k, [[bx(.24, 1, .24), C.steel]], 1, (t, m) => { const p = bob.position; W.set(-p.x, 46 - p.y, -p.z); const l = W.length(); Q.setFromUnitVectors(up, W.divideScalar(l)); m.compose(V.set(p.x, p.y + .7, p.z), Q, W.set(1, l, 1)); });
    k.spawns.push([3.6, 3.6, 2.5]); k.rare(3.4, -3.4);
    k.hill({x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: new THREE.Vector3(11, 0, 0)});
    k.signs(() => []);
  }

  const cover = (wall, crates) => ({mid: [-9.2, 9.2, 6], wall, pillar: [2.2, 9], crates, keep: [[11, 0, 3]], lane: {w: 4, d: 4, y: 4.2, at: ride}});
  const CR = [[8, 24, 2], [-8, -24, 2], [24, -8, 2], [-24, 8, 2]];
  return [
    {name: 'Theme Park', indoor: false, build: themePark, cover: cover([8, 1.6, 1.4], CR), note: 'Ride the coaster cart, run into the clown mouth'},
    {name: 'Haunted House', indoor: true, dark: true, build: hauntedHouse, cover: cover([8, 1.2, 1.6], CR), portals: [[39.2, 12, -1, 0, 0], [-39.2, -12, 1, 0, 0]], note: 'Always dark. Paintings are portals, carpet flies'},
    {name: 'Pirate Ships', indoor: false, build: pirateShips, note: 'Cannon shoots you to the other ship. Try Capture the flag'},
    {name: 'Arcade Hall', indoor: true, build: arcadeHall, cover: cover([8, 1.6, 1.4], CR), portals: [[0, 39.2, 0, -1, 0], [0, -39.2, 0, 1, 0]], note: 'You are tiny. Buttons are jump pads, screens are portals'},
    {name: 'Ice Cave', indoor: true, build: iceCave, cover: cover([8, 1.6, 1.4], CR), portals: [[-16, 16, -1, 0, 0], [16, -16, 1, 0, 0]], note: 'Blue ice is slippery. Slide down from the high decks'},
    {name: 'Clock Tower', indoor: true, build: clockTower, cover: {...cover([8, 1.6, 1.4], CR), keep: [[11, 0, 3], [0, 21, 6], [0, -21, 6], [21, 11, 4], [-21, -11, 4]], lane: {w: 4, d: 4, y: 4.4, at: a => [Math.sin(a) * -10.5, Math.sin(a) * 10.5]}}, portals: [[36, 0, 0, 1, 0], [-36, 0, 0, -1, 0]], note: 'Gears turn and carry you. Ride the pendulum'}
  ];
})();

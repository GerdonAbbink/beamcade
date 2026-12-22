// BeamCade low-poly geometry & materials. Three.js r128.
// Browser: classic <script src="lowpoly.js"> after three.min.js → window.LowPoly
// Node: import '../lowpoly.js' (needs globalThis.THREE) then globalThis.LowPoly
(function (root) {
  'use strict';

  function T() {
    var t = (typeof THREE !== 'undefined' && THREE) || (root && root.THREE);
    if (!t) throw new Error('LowPoly: THREE r128 required');
    return t;
  }

  // 60-30-10: dark solids, mid trim, neon accents. Night trim stays unlit.
  var LP_PALETTE = {
    dominant: 0x150c2c,
    secondary: 0x2c1b5e,
    accent: 0x22f0ff,
    plinth: 0x07040f,
    nightTrim: 0x22f0ff
  };

  function rgbOf(color) {
    var THREE = T();
    if (color == null) return [1, 1, 1];
    if (Array.isArray(color)) return [+color[0] || 0, +color[1] || 0, +color[2] || 0];
    if (color && color.isColor) return [color.r, color.g, color.b];
    var c = new THREE.Color(color);
    return [c.r, c.g, c.b];
  }

  function writeColor(geo, color) {
    var THREE = T();
    var rgb = rgbOf(color);
    var n = geo.attributes.position.count;
    var arr = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      arr[i * 3] = rgb[0];
      arr[i * 3 + 1] = rgb[1];
      arr[i * 3 + 2] = rgb[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  function toFlatFaceted(geo, color) {
    var g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.computeVertexNormals();
    if (color != null) writeColor(g, color);
    return g;
  }

  function vec3(v, dx, dy, dz) {
    if (v == null) return [dx, dy, dz];
    if (Array.isArray(v)) return [v[0] != null ? v[0] : dx, v[1] != null ? v[1] : dy, v[2] != null ? v[2] : dz];
    return [v.x != null ? v.x : dx, v.y != null ? v.y : dy, v.z != null ? v.z : dz];
  }

  function localMatrix(part) {
    var THREE = T();
    if (part.matrix) {
      if (part.matrix.isMatrix4) return part.matrix.clone();
      return new THREE.Matrix4().fromArray(part.matrix);
    }
    var p = vec3(part.pos, 0, 0, 0);
    var r = part.rot;
    var s = part.scale == null ? [1, 1, 1] : (typeof part.scale === 'number' ? [part.scale, part.scale, part.scale] : vec3(part.scale, 1, 1, 1));
    var pos = new THREE.Vector3(p[0], p[1], p[2]);
    var quat = new THREE.Quaternion();
    if (r && r.isQuaternion) quat.copy(r);
    else {
      var eul = r ? vec3(r, 0, 0, 0) : [0, 0, 0];
      quat.setFromEuler(new THREE.Euler(eul[0], eul[1], eul[2]));
    }
    var scl = new THREE.Vector3(s[0], s[1], s[2]);
    return new THREE.Matrix4().compose(pos, quat, scl);
  }

  function mergeGeos(parts) {
    var THREE = T();
    parts = parts || [];
    var pos = [], nrm = [], col = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i] || {};
      if (!part.geo) continue;
      var g = toFlatFaceted(part.geo);
      g.applyMatrix4(localMatrix(part));
      g.computeVertexNormals();
      var p = g.attributes.position.array;
      var n = g.attributes.normal.array;
      var rgb = rgbOf(part.color);
      for (var k = 0; k < p.length; k += 3) {
        pos.push(p[k], p[k + 1], p[k + 2]);
        nrm.push(n[k], n[k + 1], n[k + 2]);
        col.push(rgb[0], rgb[1], rgb[2]);
      }
      g.dispose();
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm), 3));
    out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }

  function assign(dst, src) {
    if (!src) return dst;
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = src[k];
    return dst;
  }

  // r128 MeshLambertMaterial has no shader flatShading flag; faceted normals do the look.
  // Stamp flatShading when the material object allows it so later Phong/Lambert swaps stay consistent.
  function lambertMat(params, opts) {
    var THREE = T();
    var o = assign({}, opts);
    var wantFlat = o.flatShading !== false;
    delete o.flatShading;
    var mat = new THREE.MeshLambertMaterial(assign(params, o));
    if (wantFlat) mat.flatShading = true;
    return mat;
  }

  function flatVertexMat(opts) {
    return lambertMat({vertexColors: true}, opts);
  }

  function flatLambert(color, opts) {
    return lambertMat({color: color}, opts);
  }

  function flatMetal(color, opts) {
    var THREE = T();
    return new THREE.MeshPhongMaterial(assign({color: color, flatShading: true, shininess: 28}, opts));
  }

  function nightTrimMat(color, opts) {
    var THREE = T();
    return new THREE.MeshBasicMaterial(assign({color: color == null ? LP_PALETTE.nightTrim : color}, opts));
  }

  function makeInstanced(geo, mat, transforms) {
    var THREE = T();
    transforms = transforms || [];
    var mesh = new THREE.InstancedMesh(geo, mat, transforms.length);
    var dummy = new THREE.Object3D();
    var hasColor = false;
    var tint = new THREE.Color();
    for (var i = 0; i < transforms.length; i++) {
      var t = transforms[i] || {};
      var p = vec3(t.pos, 0, 0, 0);
      var r = t.rot ? vec3(t.rot, 0, 0, 0) : [0, 0, 0];
      var s = t.scale == null ? [1, 1, 1] : (typeof t.scale === 'number' ? [t.scale, t.scale, t.scale] : vec3(t.scale, 1, 1, 1));
      dummy.position.set(p[0], p[1], p[2]);
      dummy.rotation.set(r[0], r[1], r[2]);
      dummy.scale.set(s[0], s[1], s[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (t.color != null) {
        hasColor = true;
        if (typeof t.color === 'number') tint.setHex(t.color);
        else if (t.color && t.color.isColor) tint.copy(t.color);
        else if (Array.isArray(t.color)) tint.setRGB(t.color[0], t.color[1], t.color[2]);
        else tint.set(t.color);
        mesh.setColorAt(i, tint);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (hasColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // r128 tints via instanceColor alone. vertexColors without a color attribute renders black.
    // r128 culls by the base geometry's sphere at the mesh origin, so spread-out copies would vanish.
    mesh.frustumCulled = false;
    return mesh;
  }

  function pushTri(pos, a, b, c) {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  }

  function pushQuad(pos, a, b, c, d) {
    pushTri(pos, a, b, c);
    pushTri(pos, a, c, d);
  }

  function geoFromPos(pos) {
    var THREE = T();
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return g;
  }

  function clampBevel(w, d, bevel) {
    var m = Math.min(w, d) * 0.45;
    var b = bevel == null ? Math.min(w, d) * 0.12 : +bevel;
    if (!(b > 0)) b = Math.min(w, d) * 0.12;
    return Math.min(b, m);
  }

  function octRing(hw, hd, y, bevel) {
    var bx = Math.min(bevel, hw * 0.9);
    var bz = Math.min(bevel, hd * 0.9);
    return [
      [-hw + bx, y, -hd], [hw - bx, y, -hd],
      [hw, y, -hd + bz], [hw, y, hd - bz],
      [hw - bx, y, hd], [-hw + bx, y, hd],
      [-hw, y, hd - bz], [-hw, y, -hd + bz]
    ];
  }

  // Rings run +X toward +Z (clockwise seen from above). Winding here keeps faces pointing out.
  function stitchRings(pos, a, b) {
    var n = a.length;
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n;
      pushQuad(pos, a[i], b[i], b[j], a[j]);
    }
  }

  function fanCap(pos, ring, up) {
    var c = [0, ring[0][1], 0];
    for (var i = 0; i < ring.length; i++) {
      var j = (i + 1) % ring.length;
      if (up) pushTri(pos, c, ring[j], ring[i]);
      else pushTri(pos, c, ring[i], ring[j]);
    }
  }

  // Octagonal chamfered block. Centered like BoxGeometry. Fits AABB w×h×d.
  function chamferBoxGeo(w, h, d, bevel) {
    w = Math.max(+w || 0, 1e-4);
    h = Math.max(+h || 0, 1e-4);
    d = Math.max(+d || 0, 1e-4);
    var hw = w / 2, hh = h / 2, hd = d / 2;
    var b = clampBevel(w, d, bevel);
    var yb = Math.min(b, hh * 0.45);
    var pos = [];
    var bot = octRing(hw, hd, -hh, b);
    var botIn = octRing(hw, hd, -hh + yb, b);
    var topIn = octRing(hw, hd, hh - yb, b);
    var top = octRing(hw * 0.92, hd * 0.92, hh, b * 0.92);
    // keep top ring inside AABB
    for (var i = 0; i < top.length; i++) {
      top[i][0] = Math.max(-hw, Math.min(hw, top[i][0]));
      top[i][2] = Math.max(-hd, Math.min(hd, top[i][2]));
    }
    fanCap(pos, bot, false);
    stitchRings(pos, bot, botIn);
    stitchRings(pos, botIn, topIn);
    stitchRings(pos, topIn, top);
    fanCap(pos, top, true);
    return toFlatFaceted(geoFromPos(pos));
  }

  function bevelPlinthGeo(w, h, d, bevel) {
    return chamferBoxGeo(w, h, d, bevel);
  }

  function ellipseRing(rx, rz, y, segs) {
    var ring = [];
    for (var i = 0; i < segs; i++) {
      var a = (i / segs) * Math.PI * 2 + Math.PI / segs;
      ring.push([Math.cos(a) * rx, y, Math.sin(a) * rz]);
    }
    return ring;
  }

  // 6–8 sided tapered column with base plinth + capital. Fits AABB w×h×d.
  function taperedPillarGeo(w, h, d, topScale, segs) {
    w = Math.max(+w || 0, 1e-4);
    h = Math.max(+h || 0, 1e-4);
    d = Math.max(+d || 0, 1e-4);
    topScale = topScale == null ? 0.72 : Math.max(0.2, Math.min(1, +topScale));
    segs = segs == null ? 8 : Math.max(6, Math.min(8, segs | 0));
    var hw = w / 2, hh = h / 2, hd = d / 2;
    var plinthH = Math.min(h * 0.1, 0.18);
    var capH = Math.min(h * 0.08, 0.14);
    var y0 = -hh, y1 = -hh + plinthH, y2 = hh - capH, y3 = hh;
    var pos = [];
    var base = ellipseRing(hw, hd, y0, segs);
    var baseTop = ellipseRing(hw, hd, y1, segs);
    var shaftBot = ellipseRing(hw * 0.78, hd * 0.78, y1, segs);
    var shaftTop = ellipseRing(hw * 0.78 * topScale, hd * 0.78 * topScale, y2, segs);
    var capBot = ellipseRing(hw * 0.92, hd * 0.92, y2, segs);
    var capTop = ellipseRing(hw * 0.92, hd * 0.92, y3, segs);
    fanCap(pos, base, false);
    stitchRings(pos, base, baseTop);
    stitchRings(pos, baseTop, shaftBot);
    stitchRings(pos, shaftBot, shaftTop);
    stitchRings(pos, shaftTop, capBot);
    stitchRings(pos, capBot, capTop);
    fanCap(pos, capTop, true);
    return toFlatFaceted(geoFromPos(pos));
  }

  // Trapezoidal cover wall. Centered. Fits AABB w×h×d.
  function barricadeGeo(w, h, d) {
    w = Math.max(+w || 0, 1e-4);
    h = Math.max(+h || 0, 1e-4);
    d = Math.max(+d || 0, 1e-4);
    var hw = w / 2, hh = h / 2, hd = d / 2;
    var pos = [];
    // profile in YZ: wide foot, kicked mid, narrower cap; extruded along X
    var y0 = -hh, y1 = -hh + h * 0.28, y2 = hh;
    var z0 = hd, z1 = hd * 0.62, z2 = hd * 0.42;
    function slab(xSign) {
      var x = hw * xSign;
      return {
        b0: [x, y0, -z0], b1: [x, y0, z0],
        m0: [x, y1, -z1], m1: [x, y1, z1],
        t0: [x, y2, -z2], t1: [x, y2, z2]
      };
    }
    var L = slab(-1), R = slab(1);
    // left / right caps
    pushQuad(pos, L.b0, L.b1, L.m1, L.m0);
    pushQuad(pos, L.m0, L.m1, L.t1, L.t0);
    pushQuad(pos, R.b1, R.b0, R.m0, R.m1);
    pushQuad(pos, R.m1, R.m0, R.t0, R.t1);
    // front (+Z) and back (−Z)
    pushQuad(pos, L.b1, R.b1, R.m1, L.m1);
    pushQuad(pos, L.m1, R.m1, R.t1, L.t1);
    pushQuad(pos, R.b0, L.b0, L.m0, R.m0);
    pushQuad(pos, R.m0, L.m0, L.t0, R.t0);
    // bottom, top
    pushQuad(pos, L.b0, R.b0, R.b1, L.b1);
    pushQuad(pos, L.t1, R.t1, R.t0, L.t0);
    return toFlatFaceted(geoFromPos(pos));
  }

  // Dark grounding slab for shadowless arenas. Fresh geo+mat each call.
  function groundPlinth(w, d, h, color) {
    var THREE = T();
    h = h == null ? 0.08 : Math.max(+h || 0.08, 1e-4);
    var geo = chamferBoxGeo(w, h, d);
    var mat = flatLambert(color == null ? LP_PALETTE.plinth : color);
    var mesh = new THREE.Mesh(geo, mat);
    return mesh;
  }

  var api = {
    LP_PALETTE: LP_PALETTE,
    toFlatFaceted: toFlatFaceted,
    mergeGeos: mergeGeos,
    flatVertexMat: flatVertexMat,
    flatLambert: flatLambert,
    flatMetal: flatMetal,
    nightTrimMat: nightTrimMat,
    makeInstanced: makeInstanced,
    chamferBoxGeo: chamferBoxGeo,
    bevelPlinthGeo: bevelPlinthGeo,
    taperedPillarGeo: taperedPillarGeo,
    barricadeGeo: barricadeGeo,
    groundPlinth: groundPlinth
  };

  root.LowPoly = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

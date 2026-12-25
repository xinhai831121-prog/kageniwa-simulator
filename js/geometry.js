(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { ROOF, HALF, SKY, BENCH } = K.const;
  const { lerp, fmtTime } = K.util;
  const { sunPos } = K.solar;
  const { LEAVES, BRANCHES, canopyDensity, canopyCenter, canopyRadii, leafWorld, branchWorld } = K.tree;

  /* ============ 几何：光斑与树影求交 ============ */
  const SURFACES = [
    { id: "floor", name: "地面", axis: "z", at: 0,       u: "x", v: "y", u0: -HALF,    u1: HALF,     v0: -HALF,    v1: HALF },
    { id: "bench", name: "长椅", axis: "z", at: BENCH.h, u: "x", v: "y", u0: BENCH.x0, u1: BENCH.x1, v0: BENCH.y0, v1: BENCH.y1 },
    { id: "north", name: "北墙", axis: "y", at: HALF,    u: "x", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF },
    { id: "east",  name: "东墙", axis: "x", at: HALF,    u: "y", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF },
    { id: "west",  name: "西墙", axis: "x", at: -HALF,   u: "y", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF },
    { id: "south", name: "南墙", axis: "y", at: -HALF,   u: "x", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF }
  ];

  function skylightCorners() {
    const S = K.state;
    return [
      { x: S.skyX - SKY, y: S.skyY - SKY, z: ROOF },
      { x: S.skyX + SKY, y: S.skyY - SKY, z: ROOF },
      { x: S.skyX + SKY, y: S.skyY + SKY, z: ROOF },
      { x: S.skyX - SKY, y: S.skyY + SKY, z: ROOF }
    ];
  }

  function clipPoly(poly, u0, u1, v0, v1) { // Sutherland–Hodgman
    function ix(a, b, axis, val) {
      const t = (val - a[axis]) / ((b[axis] - a[axis]) || 1e-9);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    const edges = [
      [p => p[0] >= u0, (a, b) => ix(a, b, 0, u0)],
      [p => p[0] <= u1, (a, b) => ix(a, b, 0, u1)],
      [p => p[1] >= v0, (a, b) => ix(a, b, 1, v0)],
      [p => p[1] <= v1, (a, b) => ix(a, b, 1, v1)]
    ];
    let out = poly;
    for (const [inside, cross] of edges) {
      const inp = out;
      out = [];
      for (let i = 0; i < inp.length; i++) {
        const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
        if (inside(cur)) {
          if (!inside(prev)) out.push(cross(prev, cur));
          out.push(cur);
        } else if (inside(prev)) {
          out.push(cross(prev, cur));
        }
      }
      if (!out.length) break;
    }
    return out;
  }

  function lightPatch(s) { // 天窗光斑投到各表面
    if (s.z <= 0.004) return [];
    const corners = skylightCorners(), res = [];
    for (const sf of SURFACES) {
      const denom = s[sf.axis];
      if (Math.abs(denom) < 1e-6) continue;
      const pts2 = [];
      let ok = true;
      for (const c of corners) {
        const k = (c[sf.axis] - sf.at) / denom;
        if (k < 0) { ok = false; break; }
        const p = { x: c.x - k * s.x, y: c.y - k * s.y, z: c.z - k * s.z };
        pts2.push([p[sf.u], p[sf.v]]);
      }
      if (!ok) continue;
      const clipped = clipPoly(pts2, sf.u0, sf.u1, sf.v0, sf.v1);
      if (clipped.length < 3) continue;
      let area = 0;
      for (let i = 0; i < clipped.length; i++) {
        const a = clipped[i], b = clipped[(i + 1) % clipped.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      area = Math.abs(area / 2);
      if (area < 0.004) continue;
      const pts3 = clipped.map(([u, v]) => {
        const p = {};
        p[sf.axis] = sf.at;
        p[sf.u] = u;
        p[sf.v] = v;
        return p;
      });
      res.push({ surf: sf, pts: pts3, area });
    }
    return res;
  }

  function shadowHit(L, s) { // 树上一点的影子：先须穿过天窗，再落到庭内表面
    const S = K.state;
    if (s.z <= 0.004 || L.z <= ROOF) return null;
    const kRoof = (L.z - ROOF) / s.z;
    const ex = L.x - kRoof * s.x, ey = L.y - kRoof * s.y;
    if (Math.abs(ex - S.skyX) > SKY || Math.abs(ey - S.skyY) > SKY) return null;
    let best = null;
    for (const sf of SURFACES) {
      const denom = s[sf.axis];
      if (Math.abs(denom) < 1e-6) continue;
      const k = (L[sf.axis] - sf.at) / denom;
      if (k <= kRoof + 1e-4) continue;
      const p = { x: L.x - k * s.x, y: L.y - k * s.y, z: L.z - k * s.z };
      if (p[sf.u] < sf.u0 - 1e-6 || p[sf.u] > sf.u1 + 1e-6 || p[sf.v] < sf.v0 - 1e-6 || p[sf.v] > sf.v1 + 1e-6) continue;
      if (!best || k < best.k) best = { surf: sf, p, k };
    }
    return best;
  }

  function benchSun(s, density) { // 长椅面采样：直射 / 树影 / 屋顶遮挡
    const S = K.state;
    if (s.z <= 0.004) return { direct: 0, tree: 0 };
    const c = canopyCenter(), r = canopyRadii();
    let direct = 0, tree = 0, n = 0;
    for (let i = 0; i < 36; i++) {
      for (let j = 0; j < 9; j++) {
        const px = lerp(BENCH.x0 + 0.03, BENCH.x1 - 0.03, i / 35);
        const py = lerp(BENCH.y0 + 0.03, BENCH.y1 - 0.03, j / 8);
        n++;
        const tRoof = (ROOF - BENCH.h) / s.z;
        const ex = px + tRoof * s.x, ey = py + tRoof * s.y;
        if (Math.abs(ex - S.skyX) > SKY || Math.abs(ey - S.skyY) > SKY) continue;
        const ox = (px - c.x) / r.x, oy = (py - c.y) / r.y, oz = (BENCH.h - c.z) / r.z;
        const dx = s.x / r.x, dy = s.y / r.y, dz = s.z / r.z;
        const A = dx * dx + dy * dy + dz * dz;
        const B = 2 * (ox * dx + oy * dy + oz * dz);
        const C = ox * ox + oy * oy + oz * oz - 1;
        const disc = B * B - 4 * A * C;
        let blocked = false;
        if (disc > 0) {
          const t2 = (-B + Math.sqrt(disc)) / (2 * A);
          if (t2 > tRoof) blocked = true;
        }
        if (blocked) {
          tree += density;
          direct += 1 - density;
        } else {
          direct += 1;
        }
      }
    }
    return { direct: direct / n, tree: tree / n };
  }

  let windowCache = { key: "", text: "" };
  function shadowWindow() { // 扫描全天，找树影入庭时段
    const S = K.state;
    const key = [S.day | 0, S.lat, S.treeH, S.canopyR, S.skyX, S.skyY].join("|");
    if (windowCache.key === key) return windowCache.text;
    const density = canopyDensity(S.day);
    const sample = LEAVES.filter((_, i) => i % 5 === 0);
    const ranges = [];
    let start = null;
    for (let t = 4; t <= 21.001; t += 1 / 12) {
      const { s, alt } = sunPos(S.lat, S.day, t);
      let frac = 0;
      if (alt > 0) {
        let hit = 0, tot = 0;
        for (const lf of sample) {
          if (lf.th > density) continue;
          tot++;
          if (shadowHit(leafWorld(lf), s)) hit++;
        }
        let bHit = 0, bTot = 0;
        for (const br of BRANCHES) {
          for (const p of br.pts) {
            bTot++;
            if (shadowHit(branchWorld(p), s)) bHit++;
          }
        }
        frac = Math.max(tot ? hit / tot : 0, bTot ? (bHit / bTot) * 0.8 : 0);
      }
      const on = frac > 0.012;
      if (on && start === null) start = t;
      if (!on && start !== null) {
        ranges.push([start, t - 1 / 12]);
        start = null;
      }
    }
    if (start !== null) ranges.push([start, 21]);
    let text;
    if (!ranges.length) {
      text = "今日树影不入庭";
    } else {
      ranges.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      const [a, b] = ranges[0];
      text = fmtTime(a) + " – " + fmtTime(b);
    }
    windowCache = { key, text };
    return text;
  }

  K.geometry = {
    SURFACES,
    skylightCorners,
    lightPatch,
    shadowHit,
    benchSun,
    shadowWindow
  };
})(window);

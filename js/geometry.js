(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { ROOF, SLAB_T, TOTAL_H, HALF, SKY, BENCH } = K.const;
  const { lerp, fmtTime } = K.util;
  const { sunPos } = K.solar;
  const { LEAVES, BRANCHES, canopyDensity, canopyCenter, canopyRadii, leafWorld, branchWorld } = K.tree;

  /* ============ 几何：光斑与树影求交（含 200 mm 屋面板天窗深井真实遮挡） ============ */
  const SURFACES = [
    { id: "floor", name: "地面", nameEn: "Floor", axis: "z", at: 0,       u: "x", v: "y", u0: -HALF,    u1: HALF,     v0: -HALF,    v1: HALF },
    { id: "bench", name: "长椅", nameEn: "Bench", axis: "z", at: BENCH.h, u: "x", v: "y", u0: BENCH.x0, u1: BENCH.x1, v0: BENCH.y0, v1: BENCH.y1 },
    { id: "north", name: "北墙", nameEn: "North wall", axis: "y", at: HALF,    u: "x", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF },
    { id: "east",  name: "东墙", nameEn: "East wall",  axis: "x", at: HALF,    u: "y", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF },
    { id: "west",  name: "西墙", nameEn: "West wall",  axis: "x", at: -HALF,   u: "y", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF },
    { id: "south", name: "南墙", nameEn: "South wall", axis: "y", at: -HALF,   u: "x", v: "z", u0: -HALF,    u1: HALF,     v0: 0,        v1: ROOF }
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

  // 计算经 200 mm 屋面板天窗深井（z=2.8 → z=2.6）自遮挡后的有效出光口矩形（位于 z = ROOF）
  function effectiveAperture(s) {
    if (s.z <= 0.004) return null;
    const S = K.state;
    const sx0 = S.skyX - SKY, sx1 = S.skyX + SKY;
    const sy0 = S.skyY - SKY, sy1 = S.skyY + SKY;
    const dx = (SLAB_T / s.z) * s.x;
    const dy = (SLAB_T / s.z) * s.y;
    const ax0 = Math.max(sx0, sx0 - dx);
    const ax1 = Math.min(sx1, sx1 - dx);
    const ay0 = Math.max(sy0, sy0 - dy);
    const ay1 = Math.min(sy1, sy1 - dy);
    if (ax0 >= ax1 - 1e-6 || ay0 >= ay1 - 1e-6) return null;
    return { ax0, ax1, ay0, ay1 };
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

  function projectRectToSurface(rect, sf, s, vMaxCap) {
    const denom = s[sf.axis];
    if (Math.abs(denom) < 1e-6) return null;
    const corners = [
      { x: rect.x0, y: rect.y0, z: ROOF },
      { x: rect.x1, y: rect.y0, z: ROOF },
      { x: rect.x1, y: rect.y1, z: ROOF },
      { x: rect.x0, y: rect.y1, z: ROOF }
    ];
    const pts2 = [];
    for (const c of corners) {
      const k = (c[sf.axis] - sf.at) / denom;
      if (k < 0) return null;
      const p = { x: c.x - k * s.x, y: c.y - k * s.y, z: c.z - k * s.z };
      pts2.push([p[sf.u], p[sf.v]]);
    }
    const vUpper = vMaxCap !== undefined ? Math.min(sf.v1, vMaxCap) : sf.v1;
    if (vUpper <= sf.v0 + 1e-6) return null;
    const clipped = clipPoly(pts2, sf.u0, sf.u1, sf.v0, vUpper);
    if (clipped.length < 3) return null;
    let area = 0;
    for (let i = 0; i < clipped.length; i++) {
      const a = clipped[i], b = clipped[(i + 1) % clipped.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    area = Math.abs(area / 2);
    if (area < 1e-5) return null;
    const pts3 = clipped.map(([u, v]) => {
      const p = {};
      p[sf.axis] = sf.at;
      p[sf.u] = u;
      p[sf.v] = v;
      return p;
    });
    return { pts: pts3, area };
  }

  function lightPatch(s) { // 经 200 mm 天窗净透光深井裁切并扣除长椅实体遮挡后的各室内表面光斑（零重叠）
    const ap = effectiveAperture(s);
    if (!ap) return [];
    const fullRect = { x0: ap.ax0, x1: ap.ax1, y0: ap.ay0, y1: ap.ay1 };

    // 反推有效出光口中落到长椅面 (z = BENCH.h) 的子矩形，确保长椅遮挡后方地面与墙面
    const kBench = (ROOF - BENCH.h) / s.z;
    const bx0 = Math.max(ap.ax0, BENCH.x0 + kBench * s.x);
    const bx1 = Math.min(ap.ax1, BENCH.x1 + kBench * s.x);
    const by0 = Math.max(ap.ay0, BENCH.y0 + kBench * s.y);
    const by1 = Math.min(ap.ay1, BENCH.y1 + kBench * s.y);
    const benchRect = (bx0 < bx1 - 1e-6 && by0 < by1 - 1e-6)
      ? { x0: bx0, x1: bx1, y0: by0, y1: by1 }
      : null;

    const res = [];
    for (const sf of SURFACES) {
      if (sf.id === "bench") {
        if (!benchRect) continue;
        const bHit = projectRectToSurface(benchRect, sf, s);
        if (!bHit || bHit.area < 0.004) continue;
        res.push({ surf: sf, pts: bHit.pts, hole: null, area: bHit.area });
        continue;
      }
      const full = projectRectToSurface(fullRect, sf, s);
      if (!full || full.area < 0.004) continue;
      let hole = null;
      let netArea = full.area;
      if (benchRect) {
        // 仅扣除位于长椅下方/后方 (z <= BENCH.h) 的被遮挡区域，因为太阳光线单调向下 (s.z > 0)
        const vCap = sf.v === "z" ? BENCH.h : undefined;
        const occ = projectRectToSurface(benchRect, sf, s, vCap);
        if (occ && occ.area > 1e-5) {
          hole = occ.pts;
          netArea = Math.max(0, full.area - occ.area);
        }
      }
      if (netArea < 0.004) continue;
      res.push({ surf: sf, pts: full.pts, hole, area: netArea });
    }
    return res;
  }

  function shadowHit(L, s) { // 树上一点的影子：先须同时穿过天窗顶口 (z=2.8) 与底口 (z=2.6)，再落到庭内表面
    if (s.z <= 0.004 || L.z <= TOTAL_H) return null;
    const ap = effectiveAperture(s);
    if (!ap) return null;
    const kRoof = (L.z - ROOF) / s.z;
    const ex = L.x - kRoof * s.x, ey = L.y - kRoof * s.y;
    if (ex < ap.ax0 || ex > ap.ax1 || ey < ap.ay0 || ey > ap.ay1) return null;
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

  function benchSun(s, density) { // 长椅面采样：直射 / 树影 / 屋顶遮挡（计入 200 mm 天窗深井）
    const ap = effectiveAperture(s);
    if (!ap) return { direct: 0, tree: 0 };
    const c = canopyCenter(), r = canopyRadii();
    let direct = 0, tree = 0, n = 0;
    for (let i = 0; i < 36; i++) {
      for (let j = 0; j < 9; j++) {
        const px = lerp(BENCH.x0 + 0.03, BENCH.x1 - 0.03, i / 35);
        const py = lerp(BENCH.y0 + 0.03, BENCH.y1 - 0.03, j / 8);
        n++;
        const tRoof = (ROOF - BENCH.h) / s.z;
        const ex = px + tRoof * s.x, ey = py + tRoof * s.y;
        if (ex < ap.ax0 || ex > ap.ax1 || ey < ap.ay0 || ey > ap.ay1) continue;
        const tTop = (TOTAL_H - BENCH.h) / s.z;
        const ox = (px - c.x) / r.x, oy = (py - c.y) / r.y, oz = (BENCH.h - c.z) / r.z;
        const dx = s.x / r.x, dy = s.y / r.y, dz = s.z / r.z;
        const A = dx * dx + dy * dy + dz * dz;
        const B = 2 * (ox * dx + oy * dy + oz * dz);
        const C = ox * ox + oy * oy + oz * oz - 1;
        const disc = B * B - 4 * A * C;
        let blocked = false;
        if (disc > 0) {
          const t2 = (-B + Math.sqrt(disc)) / (2 * A);
          if (t2 > tTop) blocked = true;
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
  function shadowWindow() { // 扫描全天（04:00–21:00，5分钟步长），以 >1.2% 设计判定阈值找树影入庭时段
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
    effectiveAperture,
    lightPatch,
    shadowHit,
    benchSun,
    shadowWindow
  };
})(window);

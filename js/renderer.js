(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { ROOF, TOTAL_H, WALL_T, HALF, SKY, DOOR, TREE, BENCH, D2R } = K.const;
  const { clamp, lerp, mulberry32 } = K.util;
  const { sunPos } = K.solar;
  const { LEAVES, BRANCHES, canopyDensity, leafPalette, canopyCenter, canopyRadii, leafWorld, branchWorld } = K.tree;
  const { skylightCorners, lightPatch, shadowHit } = K.geometry;

  const OUTER = HALF + WALL_T; // 建筑外皮半宽 2.2 m（含 200 mm 墙厚）

  /* ============ 相机与投影 ============ */
  const cv = document.getElementById("cv");
  const ctx = cv.getContext("2d");
  const plan = document.getElementById("plan");
  const pctx = plan.getContext("2d");

  let W = 800, H = 530, DPR = 1;
  let cam = {
    pos: { x: -9, y: -9, z: 5 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0, z: 1 },
    fwd: { x: 0, y: 1, z: 0 },
    focal: 600,
    cx: 400,
    cy: 265
  };

  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  function norm(a) {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  }

  function setupCamera() {
    const S = K.state;
    const az = -Math.PI * 0.556 + S.yaw; // 自南偏西望向北：树在左前景，庭内北墙/东墙/长椅清晰可见
    const target = { x: -0.58, y: -0.05, z: 1.50 };
    cam.pos = {
      x: target.x + S.dist * Math.cos(S.pitch) * Math.cos(az),
      y: target.y + S.dist * Math.cos(S.pitch) * Math.sin(az),
      z: target.z + S.dist * Math.sin(S.pitch)
    };
    const f = norm(sub(target, cam.pos));
    const right = norm(cross(f, { x: 0, y: 0, z: 1 }));
    cam.fwd = f;
    cam.right = right;
    cam.up = cross(right, f);
    cam.focal = Math.min(W, H) * 1.28;
    cam.cx = W * (W < 560 ? 0.56 : 0.59);
    cam.cy = H * 0.58;
  }

  function proj(p) {
    const d = sub(p, cam.pos);
    const z = dot(d, cam.fwd);
    return {
      x: cam.cx + (dot(d, cam.right) * cam.focal) / Math.max(z, 0.1),
      y: cam.cy - (dot(d, cam.up) * cam.focal) / Math.max(z, 0.1),
      z
    };
  }

  function tracePoly(pts) {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const q = proj(p);
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    });
    ctx.closePath();
  }

  function poly(pts, fill, stroke, lw) {
    if (pts.length < 3 && !stroke) return;
    tracePoly(pts);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 1;
      ctx.stroke();
    }
  }

  function polyGrad(pts, pStart, pEnd, stops, stroke, lw) {
    const a = proj(pStart), b = proj(pEnd);
    const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    poly(pts, g, stroke, lw);
  }

  function line3(a, b, stroke, lw) {
    const p = proj(a), q = proj(b);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw || 1;
    ctx.stroke();
  }

  /* ============ 程序化材质纹理与植物光影精灵（启动预烘焙，60fps流畅） ============ */
  function makePlasterPattern() {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const g = c.getContext("2d");
    const r = mulberry32(9102);
    for (let i = 0; i < 48; i++) {
      const x = r() * 160, y = r() * 160, rad = 16 + r() * 34;
      const dark = r() > 0.48;
      const gr = g.createRadialGradient(x, y, 2, x, y, rad);
      gr.addColorStop(0, dark ? "rgba(104,96,82,0.068)" : "rgba(255,253,248,0.075)");
      gr.addColorStop(1, "rgba(120,110,95,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 160, 160);
    }
    for (let i = 0; i < 720; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(88,80,68,0.05)" : "rgba(255,252,246,0.06)";
      g.fillRect(r() * 160, r() * 160, 1.3, 1.3);
    }
    return ctx.createPattern(c, "repeat");
  }

  function makeConcretePattern() {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const g = c.getContext("2d");
    const r = mulberry32(4417);
    for (let i = 0; i < 40; i++) {
      const x = r() * 160, y = r() * 160, rad = 18 + r() * 44;
      const gr = g.createRadialGradient(x, y, 1, x, y, rad);
      gr.addColorStop(0, r() > 0.5 ? "rgba(86,82,76,0.085)" : "rgba(255,254,250,0.065)");
      gr.addColorStop(1, "rgba(100,96,90,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 160, 160);
    }
    for (let i = 0; i < 580; i++) {
      g.fillStyle = r() > 0.45 ? "rgba(74,70,64,0.055)" : "rgba(246,244,238,0.055)";
      g.fillRect(r() * 160, r() * 160, 1.3, 1.3);
    }
    return ctx.createPattern(c, "repeat");
  }

  // 4种精细不规则叶片簇阴影精灵（带清晰叶影轮廓 + 柔和日光半影，用于 multiply 叠印）
  const shadowSprites = [101, 202, 303, 404].map(seed => {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d");
    const r = mulberry32(seed);
    g.translate(48, 48);
    // 柔散半影底晕
    const baseG = g.createRadialGradient(0, 0, 2, 0, 0, 36);
    baseG.addColorStop(0, "rgba(78,75,70,0.34)");
    baseG.addColorStop(0.6, "rgba(84,80,75,0.12)");
    baseG.addColorStop(1, "rgba(84,80,75,0)");
    g.fillStyle = baseG;
    g.beginPath();
    g.arc(0, 0, 36, 0, Math.PI * 2);
    g.fill();
    // 清晰而柔边的细叶投影（模拟阳光穿过枝叶的斑驳光影）
    const count = 7 + ((r() * 4) | 0);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (r() - 0.5) * 0.65;
      const dist = 4 + r() * 16;
      const lx = Math.cos(ang) * dist, ly = Math.sin(ang) * dist;
      const rx = 7.5 + r() * 8, ry = 2.8 + r() * 3.6;
      g.save();
      g.translate(lx, ly);
      g.rotate(ang + (r() - 0.5) * 0.85);
      const lg = g.createRadialGradient(0, 0, 0.5, 0, 0, rx);
      lg.addColorStop(0, "rgba(44,43,41,0.58)");
      lg.addColorStop(0.58, "rgba(54,52,49,0.34)");
      lg.addColorStop(1, "rgba(54,52,49,0)");
      g.fillStyle = lg;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    return c;
  });

  // 4种纤细日式落叶树叶簇形态（更轻盈透气，避免成团笨重）
  const leafClusterShapes = [511, 612, 713, 814].map(seed => {
    const r = mulberry32(seed);
    const items = [];
    const n = 5 + ((r() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.8;
      const d = 0.16 + r() * 0.44;
      items.push({
        dx: Math.cos(ang) * d,
        dy: Math.sin(ang) * d,
        rx: 0.36 + r() * 0.24,
        ry: 0.16 + r() * 0.12,
        rot: ang + (r() - 0.5) * 0.9,
        tone: 0.86 + r() * 0.28
      });
    }
    return items;
  });

  const glowSprite = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(128, 128, 2, 128, 128, 126);
    gr.addColorStop(0, "rgba(255,244,212,0.96)");
    gr.addColorStop(0.18, "rgba(255,218,142,0.48)");
    gr.addColorStop(0.5, "rgba(255,204,124,0.14)");
    gr.addColorStop(1, "rgba(255,195,110,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    return c;
  })();

  const plasterPattern = makePlasterPattern();
  const concretePattern = makeConcretePattern();

  // 室外透水碎石露台颗粒（匹配扩展后的西南退让基底 [-5.5, 3.4]）
  const GRAVEL_PEBBLES = (() => {
    const r = mulberry32(731);
    const list = [];
    for (let i = 0; i < 760; i++) {
      const x = lerp(-5.5, 3.4, r());
      const y = lerp(-5.5, 3.4, r());
      if (x > -OUTER + 0.05 && x < OUTER - 0.05 && y > -OUTER + 0.05 && y < OUTER - 0.05) continue;
      list.push({
        x, y,
        sz: 1.0 + r() * 1.8,
        tone: r() > 0.55 ? 0 : (r() > 0.45 ? 1 : 2),
        a: 0.16 + r() * 0.24
      });
    }
    return list;
  })();

  // 室外秋季自然落叶
  const FALLEN_LEAVES = (() => {
    const r = mulberry32(9901);
    const list = [];
    for (let i = 0; i < 95; i++) {
      const ang = r() * Math.PI * 2;
      const dist = 0.22 + Math.pow(r(), 0.72) * 1.95;
      const x = TREE.x + Math.cos(ang) * dist;
      const y = TREE.y + Math.sin(ang) * dist;
      if (x > -OUTER && x < OUTER && y > -OUTER && y < OUTER) continue;
      if (x < -5.45 || y < -5.45) continue;
      list.push({ x, y, rot: r() * Math.PI, sz: 0.042 + r() * 0.036, ci: (r() * 5) | 0 });
    }
    return list;
  })();

  // 树旁枯山水苔石（位于西南碎石露台，距树干与建筑外墙均留足呼吸感）
  const GARDEN_STONES = [
    { x: -4.15, y: -2.65, rx: 0.34, ry: 0.23, h: 0.24, moss: true },
    { x: -2.75, y: -4.25, rx: 0.24, ry: 0.17, h: 0.16, moss: true },
    { x: -4.55, y: -3.35, rx: 0.18, ry: 0.14, h: 0.12, moss: false }
  ];

  function skyColors(alt) {
    const stops = [
      [-12, [34, 40, 56], [56, 60, 76]],
      [0, [198, 158, 128], [238, 210, 178]],
      [12, [178, 200, 214], [240, 235, 222]],
      [42, [176, 201, 220], [245, 240, 230]]
    ];
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (alt >= stops[i][0] && alt <= stops[i + 1][0]) {
        a = stops[i];
        b = stops[i + 1];
        break;
      }
    }
    const t = clamp((alt - a[0]) / ((b[0] - a[0]) || 1), 0, 1);
    const mix = (c1, c2) => "rgb(" + c1.map((v, i) => Math.round(lerp(v, c2[i], t))).join(",") + ")";
    return [mix(a[1], b[1]), mix(a[2], b[2])];
  }

  function rgb(base, k) {
    return "rgb(" + base.map(v => Math.round(clamp(v * k, 0, 255))).join(",") + ")";
  }

  function rgba(base, k, a) {
    return "rgba(" + base.map(v => Math.round(clamp(v * k, 0, 255))).join(",") + "," + a.toFixed(3) + ")";
  }

  function overlayPattern(pts, pattern, alpha) {
    ctx.save();
    tracePoly(pts);
    ctx.clip();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* ============ 室外建筑与树木投在碎石露台上的阴影 ============ */
  function drawExteriorShadows(sun, s, density, dayLight) {
    if (sun.alt <= 1.5 || s.z <= 0.03) return;
    const shAlpha = clamp(sun.alt / 26, 0.08, 0.28) * dayLight;
    const projGround = p => {
      const k = p.z / s.z;
      return { x: p.x - k * s.x, y: p.y - k * s.y, z: 0.004 };
    };
    const topCorners = [
      { x: -OUTER, y: -OUTER, z: TOTAL_H },
      { x: OUTER, y: -OUTER, z: TOTAL_H },
      { x: OUTER, y: OUTER, z: TOTAL_H },
      { x: -OUTER, y: OUTER, z: TOTAL_H }
    ];
    const baseCorners = [
      { x: -OUTER, y: -OUTER, z: 0.004 },
      { x: OUTER, y: -OUTER, z: 0.004 },
      { x: OUTER, y: OUTER, z: 0.004 },
      { x: -OUTER, y: OUTER, z: 0.004 }
    ];
    const cast = topCorners.map(projGround);

    ctx.save();
    tracePoly([
      { x: -5.5, y: -5.5, z: 0.004 }, { x: 3.4, y: -5.5, z: 0.004 },
      { x: 3.4, y: 3.4, z: 0.004 }, { x: -5.5, y: 3.4, z: 0.004 }
    ]);
    ctx.clip();

    ctx.fillStyle = "rgba(54,49,42," + (shAlpha * 0.72).toFixed(3) + ")";
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      tracePoly([baseCorners[i], baseCorners[j], cast[j], cast[i]]);
      ctx.fill();
    }
    tracePoly(cast);
    ctx.fill();

    // 树冠投在室外碎石地面的柔和投影
    const cc = canopyCenter(), cr = canopyRadii();
    const pts = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const p3 = { x: cc.x + Math.cos(a) * cr.x * 0.9, y: cc.y + Math.sin(a) * cr.y * 0.9, z: cc.z };
      pts.push(projGround(p3));
    }
    ctx.fillStyle = "rgba(52,48,42," + (shAlpha * (0.25 + density * 0.65)).toFixed(3) + ")";
    tracePoly(pts);
    ctx.fill();

    const trunkMid = projGround({ x: TREE.x + 0.05, y: TREE.y + 0.03, z: cc.z - 0.5 * cr.z });
    line3({ x: TREE.x, y: TREE.y, z: 0.005 }, trunkMid, "rgba(52,48,42," + (shAlpha * 0.8).toFixed(3) + ")", 5);
    ctx.restore();
  }

  /* ============ 室外枯山水置石 ============ */
  function drawGardenStones(sun, dayLight) {
    const s = sun.s;
    const warm = clamp(sun.alt / 35, 0, 1);
    for (const st of GARDEN_STONES) {
      const baseP = proj({ x: st.x, y: st.y, z: 0.01 });
      const topP = proj({ x: st.x, y: st.y, z: st.h });
      if (baseP.z <= 0) continue;
      const rx = (st.rx * cam.focal) / Math.max(baseP.z, 1);
      const ry = (st.ry * 0.72 * cam.focal) / Math.max(baseP.z, 1);
      const hPx = Math.max(4, baseP.y - topP.y);

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(baseP.x - s.x * 4, baseP.y + 2, rx * 1.12, ry * 0.92, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(48,44,38," + (0.24 * dayLight).toFixed(2) + ")";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(baseP.x - rx, baseP.y);
      ctx.bezierCurveTo(baseP.x - rx * 0.95, baseP.y - hPx * 1.05, baseP.x - rx * 0.2, baseP.y - hPx * 1.15, baseP.x + rx * 0.3, baseP.y - hPx * 0.85);
      ctx.bezierCurveTo(baseP.x + rx * 0.95, baseP.y - hPx * 0.5, baseP.x + rx * 1.05, baseP.y - hPx * 0.1, baseP.x + rx * 0.85, baseP.y + ry * 0.35);
      ctx.quadraticCurveTo(baseP.x, baseP.y + ry * 0.7, baseP.x - rx, baseP.y);
      ctx.closePath();

      const g = ctx.createLinearGradient(baseP.x - rx, baseP.y - hPx, baseP.x + rx, baseP.y + ry);
      g.addColorStop(0, rgb([154 + warm * 14, 148 + warm * 10, 136], 0.36 + 0.64 * dayLight));
      g.addColorStop(0.55, rgb([116, 112, 104], 0.34 + 0.66 * dayLight));
      g.addColorStop(1, rgb([76, 73, 67], 0.34 + 0.66 * dayLight));
      ctx.fillStyle = g;
      ctx.fill();

      if (st.moss) {
        ctx.beginPath();
        ctx.ellipse(baseP.x - rx * 0.2, baseP.y - hPx * 0.45, rx * 0.42, hPx * 0.24, -0.2, 0, Math.PI * 2);
        ctx.fillStyle = rgba([100, 116, 78], 0.35 + 0.65 * dayLight, 0.46);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ============ 建筑级长椅（白混凝土底座 + 温润橡木面） ============ */
  function drawBench(dayLight, patchAlpha, patches, benchBlobs, sun) {
    // 室内阴影基调（配合天窗暖光形成层次反差）
    const kIn = 0.28 + 0.58 * dayLight;
    const seatT = 0.058;
    const zTop = BENCH.h;
    const zBot = BENCH.h - seatT;

    // 1. 地面柔和接触阴影（AO）
    poly([
      { x: BENCH.x0 - 0.06, y: BENCH.y0 - 0.08, z: 0.014 },
      { x: BENCH.x1 + 0.06, y: BENCH.y0 - 0.08, z: 0.014 },
      { x: BENCH.x1 + 0.06, y: BENCH.y1 + 0.02, z: 0.014 },
      { x: BENCH.x0 - 0.06, y: BENCH.y1 + 0.02, z: 0.014 }
    ], "rgba(34,31,27," + (0.28 * dayLight).toFixed(3) + ")");

    // 2. 白混凝土支撑墩（两侧实心白混凝土板）
    const legW = 0.095;
    const concFront = rgb([216, 211, 202], kIn);
    const concSide = rgb([184, 178, 168], kIn);
    const concDeep = rgb([154, 148, 138], kIn);
    for (const lx of [BENCH.x0 + 0.14, BENCH.x1 - 0.14 - legW]) {
      const y0 = BENCH.y0 + 0.05, y1 = BENCH.y1 - 0.05;
      poly([
        { x: lx, y: y0, z: 0.015 }, { x: lx, y: y1, z: 0.015 },
        { x: lx, y: y1, z: zBot }, { x: lx, y: y0, z: zBot }
      ], concSide, "rgba(88,82,74,0.25)", 0.7);
      poly([
        { x: lx, y: y0, z: 0.015 }, { x: lx + legW, y: y0, z: 0.015 },
        { x: lx + legW, y: y0, z: zBot }, { x: lx, y: y0, z: zBot }
      ], concFront, "rgba(88,82,74,0.28)", 0.7);
      line3({ x: lx, y: y0, z: 0.016 }, { x: lx + legW, y: y0, z: 0.016 }, "rgba(40,36,32,0.45)", 1.6);
    }
    poly([
      { x: BENCH.x0 + 0.18, y: BENCH.y0 + 0.12, z: zBot - 0.055 },
      { x: BENCH.x1 - 0.18, y: BENCH.y0 + 0.12, z: zBot - 0.055 },
      { x: BENCH.x1 - 0.18, y: BENCH.y0 + 0.12, z: zBot },
      { x: BENCH.x0 + 0.18, y: BENCH.y0 + 0.12, z: zBot }
    ], concDeep);

    // 3. 温润橡木整板椅面
    poly([
      { x: BENCH.x0, y: BENCH.y0, z: zBot }, { x: BENCH.x0, y: BENCH.y1, z: zBot },
      { x: BENCH.x0, y: BENCH.y1, z: zTop }, { x: BENCH.x0, y: BENCH.y0, z: zTop }
    ], rgb([142, 110, 76], kIn), "rgba(74,54,34,0.35)", 0.8);
    polyGrad(
      [
        { x: BENCH.x0, y: BENCH.y0, z: zBot }, { x: BENCH.x1, y: BENCH.y0, z: zBot },
        { x: BENCH.x1, y: BENCH.y0, z: zTop }, { x: BENCH.x0, y: BENCH.y0, z: zTop }
      ],
      { x: BENCH.x0, y: BENCH.y0, z: zTop },
      { x: BENCH.x0, y: BENCH.y0, z: zBot },
      [[0, rgb([176, 140, 98], kIn)], [1, rgb([132, 100, 66], kIn)]],
      "rgba(74,54,34,0.35)", 0.8
    );

    const topPts = [
      { x: BENCH.x0, y: BENCH.y0, z: zTop }, { x: BENCH.x1, y: BENCH.y0, z: zTop },
      { x: BENCH.x1, y: BENCH.y1, z: zTop }, { x: BENCH.x0, y: BENCH.y1, z: zTop }
    ];
    polyGrad(
      topPts,
      { x: BENCH.x0, y: BENCH.y0, z: zTop },
      { x: BENCH.x1, y: BENCH.y1, z: zTop },
      [[0, rgb([206, 174, 130], kIn)], [0.55, rgb([194, 160, 116], kIn)], [1, rgb([178, 146, 104], kIn)]],
      "rgba(96,72,46,0.34)", 0.8
    );
    for (let i = 1; i <= 4; i++) {
      const yy = lerp(BENCH.y0, BENCH.y1, i / 5);
      line3({ x: BENCH.x0 + 0.01, y: yy, z: zTop + 0.001 }, { x: BENCH.x1 - 0.01, y: yy, z: zTop + 0.001 }, "rgba(104,76,46,0.18)", 0.8);
    }
    line3({ x: BENCH.x0, y: BENCH.y0, z: zTop + 0.002 }, { x: BENCH.x1, y: BENCH.y0, z: zTop + 0.002 }, "rgba(255,244,224," + (0.45 * dayLight).toFixed(2) + ")", 1.1);

    // 4. 长椅上的明亮日照光斑与斑驳树影
    if (patchAlpha > 0.01 && sun.alt > 0) {
      ctx.save();
      tracePoly(topPts);
      ctx.clip();
      for (const pt of patches) {
        if (pt.surf.id === "bench") {
          const ptsLift = pt.pts.map(p => ({ ...p, z: p.z + 0.003 }));
          poly(ptsLift, "rgba(255,232,174," + (patchAlpha * 0.62).toFixed(3) + ")");
        }
      }
      ctx.globalCompositeOperation = "multiply";
      for (const b of benchBlobs) {
        ctx.globalAlpha = clamp(b.alpha * 1.35, 0, 0.56);
        ctx.drawImage(shadowSprites[b.sp], b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
      }
      ctx.restore();
    }
  }

  /* ============ 建筑配景人物（静坐观影，呼应方案美学） ============ */
  function drawFigure(dayLight) {
    const base = { x: 0.56, y: 1.76, z: BENCH.h };
    const p = proj(base), top = proj({ x: base.x, y: base.y, z: base.z + 0.94 });
    const u = Math.abs(p.y - top.y) / 0.94;
    if (u < 6) return;

    const kL = 0.36 + 0.62 * dayLight;
    const shirtLit = rgb([238, 231, 218], kL);
    const shirtShd = rgb([180, 170, 155], kL);
    const pantsCol = rgb([42, 42, 45], kL);
    const hairCol = rgb([30, 28, 26], kL);
    const skinCol = rgb([208, 178, 152], kL);
    const shoeCol = rgb([232, 229, 222], kL);

    ctx.save();
    ctx.fillStyle = "rgba(34,30,26," + (0.30 * dayLight).toFixed(2) + ")";
    ctx.beginPath();
    ctx.ellipse(p.x - 0.04 * u, p.y + 0.02 * u, 0.18 * u, 0.06 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    const footP = proj({ x: base.x - 0.16, y: base.y - 0.36, z: 0.016 });
    ctx.beginPath();
    ctx.ellipse(footP.x, footP.y, 0.16 * u, 0.05 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // 宽松深色长裤
    ctx.fillStyle = pantsCol;
    ctx.beginPath();
    ctx.moveTo(p.x + 0.08 * u, p.y - 0.08 * u);
    ctx.quadraticCurveTo(p.x - 0.14 * u, p.y - 0.08 * u, p.x - 0.31 * u, p.y + 0.04 * u);
    ctx.quadraticCurveTo(p.x - 0.36 * u, p.y + 0.10 * u, p.x - 0.34 * u, p.y + 0.43 * u);
    ctx.lineTo(p.x - 0.22 * u, p.y + 0.44 * u);
    ctx.quadraticCurveTo(p.x - 0.22 * u, p.y + 0.22 * u, p.x - 0.18 * u, p.y + 0.12 * u);
    ctx.lineTo(p.x + 0.04 * u, p.y + 0.05 * u);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shoeCol;
    ctx.beginPath();
    ctx.ellipse(p.x - 0.31 * u, p.y + 0.46 * u, 0.095 * u, 0.036 * u, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // 米白亚麻衬衫
    const shGrad = ctx.createLinearGradient(p.x - 0.16 * u, p.y - 0.56 * u, p.x + 0.12 * u, p.y);
    shGrad.addColorStop(0, shirtLit);
    shGrad.addColorStop(1, shirtShd);
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.moveTo(p.x + 0.09 * u, p.y - 0.04 * u);
    ctx.quadraticCurveTo(p.x + 0.11 * u, p.y - 0.34 * u, p.x + 0.02 * u, p.y - 0.53 * u);
    ctx.quadraticCurveTo(p.x - 0.07 * u, p.y - 0.56 * u, p.x - 0.14 * u, p.y - 0.46 * u);
    ctx.quadraticCurveTo(p.x - 0.18 * u, p.y - 0.22 * u, p.x - 0.12 * u, p.y - 0.03 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(76,68,56,0.22)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.strokeStyle = shirtShd;
    ctx.lineWidth = 0.08 * u;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x - 0.04 * u, p.y - 0.45 * u);
    ctx.quadraticCurveTo(p.x - 0.16 * u, p.y - 0.20 * u, p.x - 0.23 * u, p.y - 0.01 * u);
    ctx.stroke();

    ctx.fillStyle = skinCol;
    ctx.beginPath();
    ctx.arc(p.x - 0.06 * u, p.y - 0.64 * u, 0.09 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hairCol;
    ctx.beginPath();
    ctx.arc(p.x - 0.045 * u, p.y - 0.665 * u, 0.096 * u, Math.PI * 0.88, Math.PI * 2.28);
    ctx.quadraticCurveTo(p.x + 0.05 * u, p.y - 0.58 * u, p.x - 0.04 * u, p.y - 0.61 * u);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ============ 写实庭院落叶树（清雅舒展，受太阳方向立体明暗） ============ */
  function drawTree(sun, density, dayLight) {
    const S = K.state;
    const s = sun.s;
    const c = canopyCenter(), rRad = canopyRadii();
    const trunkTop = { x: TREE.x + 0.10, y: TREE.y + 0.07, z: c.z - 0.48 * rRad.z };
    const trunkMid = { x: TREE.x - 0.03, y: TREE.y + 0.02, z: (c.z - 0.48 * rRad.z) * 0.50 };
    const trunkBase = { x: TREE.x, y: TREE.y, z: 0 };

    // 树池土坡与树根阴影
    const tp = proj({ x: TREE.x, y: TREE.y, z: 0.015 });
    if (tp.z > 0) {
      const rx = (0.58 * cam.focal) / Math.max(tp.z, 1);
      const ry = (0.20 * cam.focal) / Math.max(tp.z, 1);
      ctx.beginPath();
      ctx.ellipse(tp.x, tp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgba([112, 98, 80], 0.36 + 0.64 * dayLight, 0.42);
      ctx.fill();
      ctx.strokeStyle = rgba([92, 80, 64], 0.4 + 0.6 * dayLight, 0.4);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 纤雅微弯树干（自然 S 形收分 + 根盘）
    const pb = proj(trunkBase), pm = proj(trunkMid), pt = proj(trunkTop);
    const wBase = (0.25 * cam.focal) / Math.max(pb.z, 1);
    const wMid = (0.145 * cam.focal) / Math.max(pm.z, 1);
    const wTop = (0.082 * cam.focal) / Math.max(pt.z, 1);
    const dx = pt.x - pb.x, dy = pt.y - pb.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const barkLit = rgb([124, 106, 86], 0.38 + 0.62 * dayLight);
    const barkShd = rgb([66, 54, 42], 0.38 + 0.62 * dayLight);
    const bg = ctx.createLinearGradient(pb.x - nx * wBase, pb.y, pb.x + nx * wBase, pb.y);
    bg.addColorStop(0, barkShd);
    bg.addColorStop(0.55, barkLit);
    bg.addColorStop(1, barkShd);

    ctx.beginPath();
    ctx.moveTo(pb.x + nx * wBase * 0.72, pb.y + ny * wBase * 0.72);
    ctx.quadraticCurveTo(pm.x + nx * wMid * 0.52, pm.y + ny * wMid * 0.52, pt.x + nx * wTop * 0.5, pt.y + ny * wTop * 0.5);
    ctx.lineTo(pt.x - nx * wTop * 0.5, pt.y - ny * wTop * 0.5);
    ctx.quadraticCurveTo(pm.x - nx * wMid * 0.52, pm.y - ny * wMid * 0.52, pb.x - nx * wBase * 0.72, pb.y - ny * wBase * 0.72);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();

    // 分级收分枝干（远端枝干先画在叶后）
    ctx.lineCap = "round";
    for (const br of BRANCHES) {
      const qPts = br.pts.map(p => proj(branchWorld(p)));
      for (let i = 0; i < qPts.length - 1; i++) {
        const taper = [2.3, 1.35, 0.78][i] || 0.65;
        ctx.beginPath();
        ctx.moveTo(qPts[i].x, qPts[i].y);
        ctx.lineTo(qPts[i + 1].x, qPts[i + 1].y);
        ctx.strokeStyle = i === 0 ? barkShd : rgba([86, 72, 56], 0.4 + 0.6 * dayLight, 0.90);
        ctx.lineWidth = Math.max(0.65, br.w * taper * (cam.focal / Math.max(qPts[i].z, 2)) * 0.0095);
        ctx.stroke();
      }
    }

    // 有机叶片簇（轻盈通透，含真实太阳向光/背光立体明暗）
    const palette = leafPalette(S.day);
    const visible = LEAVES
      .map((lf, idx) => ({ lf, idx }))
      .filter(({ lf }) => lf.th <= density)
      .map(({ lf, idx }) => {
        const wPos = leafWorld(lf);
        return { lf, idx, wPos, p: proj(wPos) };
      })
      .sort((a, b) => b.p.z - a.p.z);

    for (const { lf, idx, wPos, p } of visible) {
      if (p.z <= 0.2) continue;
      const col = palette[lf.ci];
      const dir = norm({ x: wPos.x - c.x, y: wPos.y - c.y, z: wPos.z - c.z + 0.22 });
      const sunDot = sun.alt > 0 ? clamp(dot(dir, s) * 0.5 + 0.5, 0.12, 1.15) : 0.45;
      const warmLift = sun.alt > 0 ? clamp(dot(dir, s), 0, 1) * 20 : 0;
      const k = (0.28 + 0.72 * dayLight) * lf.shade * (0.64 + 0.46 * sunDot);
      const baseR = (lf.size * 0.74 * cam.focal) / Math.max(p.z, 1);
      const shape = leafClusterShapes[idx & 3];

      for (const item of shape) {
        const lx = p.x + item.dx * baseR;
        const ly = p.y + item.dy * baseR;
        const kk = k * item.tone;
        const rr = Math.round(clamp(col[0] * kk + warmLift, 0, 255));
        const gg = Math.round(clamp(col[1] * kk + warmLift * 0.75, 0, 255));
        const bb = Math.round(clamp(col[2] * kk + warmLift * 0.22, 0, 255));
        ctx.fillStyle = "rgba(" + rr + "," + gg + "," + bb + ",0.82)";
        ctx.beginPath();
        ctx.ellipse(lx, ly, Math.max(1.1, item.rx * baseR), Math.max(0.7, item.ry * baseR), item.rot, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 少量前景细枝梢微露于叶冠之中，增加树体骨感与真实感
    for (let b = 0; b < BRANCHES.length; b += 3) {
      const br = BRANCHES[b];
      const q1 = proj(branchWorld(br.pts[0]));
      const q2 = proj(branchWorld(br.pts[1]));
      if (q1.z > 0 && q2.z > 0) {
        ctx.beginPath();
        ctx.moveTo(q1.x, q1.y);
        ctx.lineTo(q2.x, q2.y);
        ctx.strokeStyle = rgba([74, 60, 46], 0.4 + 0.6 * dayLight, 0.42);
        ctx.lineWidth = Math.max(0.7, br.w * 1.1);
        ctx.stroke();
      }
    }
  }

  /* ============ 精炼建筑引线标注（零重叠排版） ============ */
  function drawLabels() {
    const S = K.state;
    const small = W < 560;
    const items = [
      { p: { x: S.skyX + SKY, y: S.skyY + SKY, z: TOTAL_H }, dx: small ? -106 : 12, dy: small ? -28 : -48, t: "天窗 1200×1200" },
      { p: { x: BENCH.x1, y: BENCH.y0, z: BENCH.h }, dx: small ? -128 : 26, dy: small ? 18 : 14, t: small ? "长椅 1800×450" : "白混凝土+橡木长椅 1800×450" }
    ];
    if (!small) {
      items.push({ p: { x: TREE.x, y: TREE.y, z: S.treeH + 0.14 }, dx: 18, dy: -8, t: "既有落叶树 · 西南墙外" });
      items.push({ p: { x: OUTER, y: HALF, z: TOTAL_H }, dx: 12, dy: 12, t: "石灰白墙 · 净高 2.6 m / 总高 2.8 m" });
      items.push({ p: { x: (DOOR.x0 + DOOR.x1) * 0.5, y: -HALF, z: 0.15 }, dx: 18, dy: 26, t: "2400 无框推拉玻璃门" });
    }
    ctx.font = (small ? "11px" : "11.5px") + ' "Noto Sans SC",-apple-system,"PingFang SC",sans-serif';
    for (const it of items) {
      const q = proj(it.p);
      if (q.z <= 0) continue;
      const tx = q.x + it.dx, ty = q.y + it.dy;
      const w = ctx.measureText(it.t).width + 16;
      const bx = clamp(tx, 14, W - w - 18), by = clamp(ty - 12, 14, H - 40);
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(bx + (bx > q.x ? 0 : w), by + 11.5);
      ctx.strokeStyle = "rgba(64,58,48,0.44)";
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(q.x, q.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(64,58,48,0.82)";
      ctx.fill();
      ctx.fillStyle = "rgba(253,250,244,0.92)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, w, 23, 6);
      else ctx.rect(bx, by, w, 23);
      ctx.fill();
      ctx.strokeStyle = "rgba(136,124,104,0.36)";
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.fillStyle = "#3a362e";
      ctx.textBaseline = "middle";
      ctx.fillText(it.t, bx + 8, by + 12);
    }
  }

  /* ============ 平面小图（统一坐标系：树干 (-3.50,-3.50)，外墙角距树干 1.84 m > 1.80 m 滴水线） ============ */
  function drawPlan(sun, density, lang) {
    const S = K.state;
    const isEn = lang === "en";
    const s2 = 300, m = 22, span = 10.6;
    const scale = (s2 - 2 * m) / span;
    // 将世界 [-5.8, +4.8] 居中映射，保证 (-3.5, -3.5) 树冠与 (+2.2, +2.2) 建筑均完整居中
    const cxWorld = -1.0, cyWorld = -1.0;
    const X = x => s2 / 2 + (x - cxWorld) * scale;
    const Y = y => s2 / 2 - (y - cyWorld) * scale;
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.clearRect(0, 0, s2, s2);
    pctx.fillStyle = "#f7f3ea";
    pctx.fillRect(0, 0, s2, s2);

    // 室外透水碎石露台 [-5.5, 3.4]
    pctx.fillStyle = "#e8e0cf";
    pctx.fillRect(X(-5.5), Y(3.4), 8.9 * scale, 8.9 * scale);

    // 基准滴水线虚线圈（R = 1.8 m，直观可见建筑外墙位于圈外）
    pctx.save();
    pctx.setLineDash([4, 3]);
    pctx.beginPath();
    pctx.arc(X(TREE.x), Y(TREE.y), 1.8 * scale, 0, Math.PI * 2);
    pctx.strokeStyle = "rgba(74,93,67,0.55)";
    pctx.lineWidth = 1.1;
    pctx.stroke();
    pctx.restore();

    // 200mm 墙体外轮廓 (4400 × 4400)
    pctx.fillStyle = "#7c7464";
    pctx.fillRect(X(-OUTER), Y(OUTER), (OUTER * 2) * scale, (OUTER * 2) * scale);

    // 4000 × 4000 室内抛光混凝土
    pctx.fillStyle = "#f7f4ec";
    pctx.fillRect(X(-HALF), Y(HALF), 4 * scale, 4 * scale);

    // 2400mm 无框推拉玻璃门
    pctx.fillStyle = "#dce9ef";
    pctx.fillRect(X(DOOR.x0), Y(-HALF), (DOOR.x1 - DOOR.x0) * scale, WALL_T * scale);
    pctx.strokeStyle = "#5c8094";
    pctx.lineWidth = 1.4;
    pctx.beginPath();
    pctx.moveTo(X(DOOR.x0), Y(-HALF - WALL_T * 0.5));
    pctx.lineTo(X(DOOR.x1), Y(-HALF - WALL_T * 0.5));
    pctx.stroke();

    // 天窗 1200×1200
    pctx.fillStyle = "rgba(150,192,214,0.42)";
    pctx.strokeStyle = "#577688";
    pctx.lineWidth = 1.5;
    pctx.fillRect(X(S.skyX - SKY), Y(S.skyY + SKY), 1.2 * scale, 1.2 * scale);
    pctx.strokeRect(X(S.skyX - SKY), Y(S.skyY + SKY), 1.2 * scale, 1.2 * scale);

    // 长椅 1800×450（北墙东段）
    pctx.fillStyle = "#b38e64";
    pctx.fillRect(X(BENCH.x0), Y(BENCH.y1), (BENCH.x1 - BENCH.x0) * scale, (BENCH.y1 - BENCH.y0) * scale);

    // 西南既有落叶树冠
    const pal = leafPalette(S.day)[1];
    pctx.beginPath();
    pctx.arc(X(TREE.x), Y(TREE.y), S.canopyR * scale, 0, Math.PI * 2);
    pctx.fillStyle = "rgba(" + pal.join(",") + "," + (0.16 + density * 0.48).toFixed(2) + ")";
    pctx.fill();
    pctx.strokeStyle = "rgba(74,93,67,0.72)";
    pctx.lineWidth = 1.3;
    pctx.stroke();
    pctx.beginPath();
    pctx.arc(X(TREE.x), Y(TREE.y), 3.2, 0, Math.PI * 2);
    pctx.fillStyle = "#6b543c";
    pctx.fill();

    if (sun.alt > 0) {
      const az = sun.az * D2R;
      const from = { x: Math.sin(az) * 4.3, y: Math.cos(az) * 4.3 };
      const to = { x: Math.sin(az) * 2.55, y: Math.cos(az) * 2.55 };
      pctx.strokeStyle = "#c08a2d";
      pctx.fillStyle = "#c08a2d";
      pctx.lineWidth = 2.3;
      pctx.beginPath();
      pctx.moveTo(X(from.x), Y(from.y));
      pctx.lineTo(X(to.x), Y(to.y));
      pctx.stroke();
      const ang = Math.atan2(Y(to.y) - Y(from.y), X(to.x) - X(from.x));
      pctx.beginPath();
      pctx.moveTo(X(to.x), Y(to.y));
      pctx.lineTo(X(to.x) - 10 * Math.cos(ang - 0.42), Y(to.y) - 10 * Math.sin(ang - 0.42));
      pctx.lineTo(X(to.x) - 10 * Math.cos(ang + 0.42), Y(to.y) - 10 * Math.sin(ang + 0.42));
      pctx.closePath();
      pctx.fill();
      pctx.beginPath();
      pctx.arc(X(from.x), Y(from.y), 5.2, 0, Math.PI * 2);
      pctx.fillStyle = "#ecc05d";
      pctx.fill();
      pctx.strokeStyle = "#b88226";
      pctx.lineWidth = 1.3;
      pctx.stroke();
    }

    pctx.fillStyle = "#3f3b33";
    pctx.font = 'bold 14px "Georgia","Noto Serif SC",serif';
    pctx.textAlign = "center";
    pctx.fillText("N", s2 - 22, 24);
    pctx.beginPath();
    pctx.moveTo(s2 - 22, 30);
    pctx.lineTo(s2 - 26.5, 43);
    pctx.lineTo(s2 - 17.5, 43);
    pctx.closePath();
    pctx.fillStyle = "#7c7464";
    pctx.fill();

    pctx.font = '11px "Segoe UI","Noto Sans SC",sans-serif';
    pctx.fillStyle = "#5c564a";
    pctx.textAlign = "center";
    pctx.fillText(isEn ? "Tree" : "落叶树", X(TREE.x), Y(TREE.y) + S.canopyR * scale + 13);
    pctx.fillText(isEn ? "Sky" : "天窗", X(S.skyX), Y(S.skyY) + 4);
  }

  /* ============ 主渲染 ============ */
  function render() {
    const S = K.state;
    setupCamera();
    const sun = sunPos(S.lat, S.day, S.time), s = sun.s;
    const density = canopyDensity(S.day);
    const dayLight = clamp((sun.alt + 2) / 26, 0.14, 1);
    const kOut = 0.34 + 0.66 * dayLight; // 室外受光亮度
    const kIn = 0.28 + 0.56 * dayLight;  // 室内背光静谧基调（与天窗暖日光形成美术馆级明暗反差）
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    /* 1. 大气天空背景 */
    const [skyTop, skyBot] = skyColors(sun.alt);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, skyTop);
    grad.addColorStop(0.68, skyBot);
    grad.addColorStop(1, skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const hGlow = ctx.createLinearGradient(0, H * 0.45, 0, H);
    hGlow.addColorStop(0, "rgba(255,250,242,0)");
    hGlow.addColorStop(1, "rgba(232,224,208," + (0.30 * dayLight).toFixed(2) + ")");
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);

    if (sun.alt < -1) {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      const sr = mulberry32(42);
      for (let i = 0; i < 90; i++) {
        const x = sr() * W, y = sr() * H * 0.55, r = sr() * 1.3 + 0.3;
        ctx.globalAlpha = clamp((-sun.alt - 1) / 8, 0, 1) * (0.35 + sr() * 0.65);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (sun.alt > -3) {
      const sp = proj({ x: s.x * 40, y: s.y * 40, z: s.z * 40 });
      if (sp.z > 0 && sp.x > -180 && sp.x < W + 180 && sp.y > -180 && sp.y < H + 100) {
        const R = 210 * clamp((sun.alt + 8) / 30, 0.35, 1);
        ctx.globalAlpha = clamp((sun.alt + 3) / 10, 0, 1);
        ctx.drawImage(glowSprite, sp.x - R, sp.y - R, R * 2, R * 2);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 15, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,248,228,0.96)";
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    /* 2. 建筑基地底座与室外透水碎石露台（扩展西南边界以完整承载退让后的树木与滴水线） */
    const B = { x0: -5.5, x1: 3.4, y0: -5.5, y1: 3.4, z0: -0.34 };
    // 底座下方柔和承托投影
    poly(
      [
        { x: B.x0 - 0.18, y: B.y0 - 0.18, z: B.z0 - 0.04 },
        { x: B.x1 + 0.18, y: B.y0 - 0.18, z: B.z0 - 0.04 },
        { x: B.x1 + 0.18, y: B.y1 + 0.12, z: B.z0 - 0.04 },
        { x: B.x0 - 0.18, y: B.y1 + 0.12, z: B.z0 - 0.04 }
      ],
      "rgba(64,56,44," + (0.12 * dayLight).toFixed(2) + ")"
    );
    polyGrad(
      [{ x: B.x0, y: B.y0, z: B.z0 }, { x: B.x1, y: B.y0, z: B.z0 }, { x: B.x1, y: B.y0, z: 0 }, { x: B.x0, y: B.y0, z: 0 }],
      { x: B.x0, y: B.y0, z: 0 }, { x: B.x0, y: B.y0, z: B.z0 },
      [[0, rgb([182, 173, 156], kOut)], [1, rgb([138, 130, 115], kOut)]]
    );
    polyGrad(
      [{ x: B.x0, y: B.y0, z: B.z0 }, { x: B.x0, y: B.y1, z: B.z0 }, { x: B.x0, y: B.y1, z: 0 }, { x: B.x0, y: B.y0, z: 0 }],
      { x: B.x0, y: B.y0, z: 0 }, { x: B.x0, y: B.y0, z: B.z0 },
      [[0, rgb([162, 153, 136], kOut)], [1, rgb([120, 112, 98], kOut)]]
    );

    const terracePts = [
      { x: B.x0, y: B.y0, z: 0 }, { x: B.x1, y: B.y0, z: 0 },
      { x: B.x1, y: B.y1, z: 0 }, { x: B.x0, y: B.y1, z: 0 }
    ];
    polyGrad(
      terracePts,
      { x: B.x0, y: B.y0, z: 0 }, { x: B.x1, y: B.y1, z: 0 },
      [[0, rgb([214, 206, 190], kOut)], [1, rgb([195, 187, 170], kOut)]]
    );
    overlayPattern(terracePts, concretePattern, 0.55);

    const pebbleCols = ["rgba(96,88,76,", "rgba(242,238,228,", "rgba(134,126,112,"];
    for (const pb of GRAVEL_PEBBLES) {
      const p = proj({ x: pb.x, y: pb.y, z: 0.004 });
      if (p.z <= 0) continue;
      ctx.fillStyle = pebbleCols[pb.tone] + (pb.a * dayLight).toFixed(2) + ")";
      ctx.fillRect(p.x, p.y, pb.sz, pb.sz * 0.8);
    }

    if (S.day >= 255 || S.day <= 35) {
      const fallAmt = S.day >= 255 ? clamp((S.day - 255) / 55, 0, 1) : clamp(1 - S.day / 45, 0, 0.5);
      const autPal = leafPalette(295);
      for (const fl of FALLEN_LEAVES) {
        const q = proj({ x: fl.x, y: fl.y, z: 0.006 });
        if (q.z <= 0) continue;
        const r = (fl.sz * cam.focal) / Math.max(q.z, 1);
        const col = autPal[fl.ci];
        ctx.fillStyle = rgba(col, kOut * 0.85, 0.65 * fallAmt);
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, r, r * 0.5, fl.rot, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawExteriorShadows(sun, s, density, dayLight);
    drawGardenStones(sun, dayLight);

    /* 3. 4×4 m 室内抛光混凝土庭院地面（静谧冷暖灰基调，烘托天窗光斑） */
    const floorPts = [
      { x: -HALF, y: -HALF, z: 0.01 }, { x: HALF, y: -HALF, z: 0.01 },
      { x: HALF, y: HALF, z: 0.01 }, { x: -HALF, y: HALF, z: 0.01 }
    ];
    polyGrad(
      floorPts,
      { x: -HALF, y: -HALF, z: 0.01 }, { x: HALF, y: HALF, z: 0.01 },
      [
        [0, rgb([206, 201, 193], kIn)],
        [0.52, rgb([194, 189, 181], kIn)],
        [1, rgb([178, 173, 165], kIn)]
      ]
    );
    overlayPattern(floorPts, concretePattern, 0.9);
    // 细微建筑伸缩缝
    line3({ x: 0, y: -HALF, z: 0.012 }, { x: 0, y: HALF, z: 0.012 }, "rgba(96,90,82,0.16)", 0.8);
    line3({ x: -HALF, y: 0, z: 0.012 }, { x: HALF, y: 0, z: 0.012 }, "rgba(96,90,82,0.16)", 0.8);
    // 墙脚 AO 环境光遮蔽
    polyGrad(
      [{ x: -HALF, y: HALF - 0.45, z: 0.012 }, { x: HALF, y: HALF - 0.45, z: 0.012 }, { x: HALF, y: HALF, z: 0.012 }, { x: -HALF, y: HALF, z: 0.012 }],
      { x: 0, y: HALF, z: 0.012 }, { x: 0, y: HALF - 0.45, z: 0.012 },
      [[0, "rgba(42,38,34," + (0.26 * dayLight).toFixed(3) + ")"], [1, "rgba(42,38,34,0)"]]
    );
    polyGrad(
      [{ x: HALF - 0.45, y: -HALF, z: 0.012 }, { x: HALF, y: -HALF, z: 0.012 }, { x: HALF, y: HALF, z: 0.012 }, { x: HALF - 0.45, y: HALF, z: 0.012 }],
      { x: HALF, y: 0, z: 0.012 }, { x: HALF - 0.45, y: 0, z: 0.012 },
      [[0, "rgba(42,38,34," + (0.24 * dayLight).toFixed(3) + ")"], [1, "rgba(42,38,34,0)"]]
    );

    /* 4. 室内石灰涂料白墙（美术馆式漫射阴影基调 + 200mm 实体墙厚） */
    const northInner = [
      { x: -HALF, y: HALF, z: 0.01 }, { x: HALF, y: HALF, z: 0.01 },
      { x: HALF, y: HALF, z: ROOF }, { x: -HALF, y: HALF, z: ROOF }
    ];
    const eastInner = [
      { x: HALF, y: -HALF, z: 0.01 }, { x: HALF, y: HALF, z: 0.01 },
      { x: HALF, y: HALF, z: ROOF }, { x: HALF, y: -HALF, z: ROOF }
    ];
    const eastVisibleSolid = cam.pos.x < HALF - 0.05;

    // 北墙内面（上檐暗影 -> 中段柔光 -> 踢脚微暗）
    polyGrad(
      northInner,
      { x: 0, y: HALF, z: ROOF }, { x: 0, y: HALF, z: 0 },
      [
        [0, rgb([204, 199, 190], kIn)],
        [0.16, rgb([224, 219, 210], kIn)],
        [0.82, rgb([216, 211, 201], kIn)],
        [1, rgb([196, 190, 180], kIn)]
      ]
    );
    overlayPattern(northInner, plasterPattern, 1.0);
    // 东北阴角柔和过渡暗影
    polyGrad(
      [{ x: HALF - 0.55, y: HALF - 0.002, z: 0.01 }, { x: HALF, y: HALF - 0.002, z: 0.01 }, { x: HALF, y: HALF - 0.002, z: ROOF }, { x: HALF - 0.55, y: HALF - 0.002, z: ROOF }],
      { x: HALF, y: HALF, z: 1.3 }, { x: HALF - 0.55, y: HALF, z: 1.3 },
      [[0, "rgba(56,51,44," + (0.20 * dayLight).toFixed(3) + ")"], [1, "rgba(56,51,44,0)"]]
    );

    if (eastVisibleSolid) {
      // 东墙内面（略低于北墙半阶，增强体块转折）
      polyGrad(
        eastInner,
        { x: HALF, y: 0, z: ROOF }, { x: HALF, y: 0, z: 0 },
        [
          [0, rgb([188, 183, 173], kIn)],
          [0.18, rgb([208, 202, 192], kIn)],
          [0.84, rgb([200, 194, 183], kIn)],
          [1, rgb([182, 176, 166], kIn)]
        ]
      );
      overlayPattern(eastInner, plasterPattern, 1.0);
      line3({ x: HALF, y: HALF, z: 0.01 }, { x: HALF, y: HALF, z: ROOF }, "rgba(76,70,60,0.38)", 1.0);
      // 东墙南端 200mm 实体断面
      polyGrad(
        [{ x: HALF, y: -HALF, z: 0 }, { x: OUTER, y: -HALF, z: 0 }, { x: OUTER, y: -HALF, z: TOTAL_H }, { x: HALF, y: -HALF, z: TOTAL_H }],
        { x: HALF, y: -HALF, z: TOTAL_H }, { x: HALF, y: -HALF, z: 0 },
        [[0, rgb([226, 220, 208], kOut)], [1, rgb([204, 197, 184], kOut)]],
        "rgba(88,80,68,0.42)", 0.9
      );
    }

    // 北墙西端 200mm 实体断面
    polyGrad(
      [{ x: -OUTER, y: HALF, z: 0 }, { x: -HALF, y: HALF, z: 0 }, { x: -HALF, y: HALF, z: TOTAL_H }, { x: -OUTER, y: HALF, z: TOTAL_H }],
      { x: -HALF, y: HALF, z: TOTAL_H }, { x: -HALF, y: HALF, z: 0 },
      [[0, rgb([220, 214, 202], kOut)], [1, rgb([196, 190, 178], kOut)]],
      "rgba(88,80,68,0.42)", 0.9
    );

    /* 5. 天窗直射光斑（温暖通透的日光高光区，与室内静谧白墙形成强烈诗意反差） */
    const patches = lightPatch(s);
    const patchAlpha = clamp(sun.alt / 30, 0, 1) * 0.88;
    const warmFactor = clamp(1 - sun.alt / 48, 0, 1);
    const sunR = 255;
    const sunG = Math.round(lerp(249, 232, warmFactor));
    const sunB = Math.round(lerp(232, 186, warmFactor));

    if (patchAlpha > 0.01) {
      for (const pt of patches) {
        if (pt.surf.id === "bench") continue;
        const ghost = pt.surf.id === "west" || pt.surf.id === "south" || (!eastVisibleSolid && pt.surf.id === "east");
        const mult = ghost ? 0.16 : 1;

        ctx.save();
        // 严格裁除被 0.45 m 高实体长椅遮挡的地面与墙面光斑区域
        if (pt.hole && pt.hole.length >= 3) {
          const hp = pt.hole.map(proj);
          ctx.beginPath();
          ctx.rect(0, 0, W, H);
          ctx.moveTo(hp[0].x, hp[0].y);
          for (let i = 1; i < hp.length; i++) ctx.lineTo(hp[i].x, hp[i].y);
          ctx.closePath();
          ctx.clip("evenodd");
        }

        const c = pt.pts.reduce((a, p) => ({ x: a.x + p.x / pt.pts.length, y: a.y + p.y / pt.pts.length, z: a.z + p.z / pt.pts.length }), { x: 0, y: 0, z: 0 });
        // 墙面柔和二次漫反射光晕
        const halo = pt.pts.map(p => ({ x: lerp(c.x, p.x, 1.12), y: lerp(c.y, p.y, 1.12), z: lerp(c.z, p.z, 1.12) }));
        poly(halo, "rgba(" + sunR + "," + sunG + "," + sunB + "," + (patchAlpha * 0.18 * mult).toFixed(3) + ")");
        // 主直射光斑（白墙瞬间被点亮）
        poly(pt.pts, "rgba(" + sunR + "," + sunG + "," + sunB + "," + (patchAlpha * 0.82 * mult).toFixed(3) + ")");
        // 日光中心微亮核
        const inner = pt.pts.map(p => ({ x: lerp(c.x, p.x, 0.90), y: lerp(c.y, p.y, 0.90), z: lerp(c.z, p.z, 0.90) }));
        poly(inner, "rgba(255,253,245," + (patchAlpha * 0.45 * mult).toFixed(3) + ")");
        ctx.restore();
      }
    }

    /* 6. 树影（枝条影 + 叶片簇 multiply 叠印，通透立体、清晰可读） */
    const tally = {};
    let shadowCount = 0;
    const benchBlobs = [];
    if (sun.alt > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.lineCap = "round";

      // 枝影
      for (const br of BRANCHES) {
        let prev = null;
        for (let seg = 0; seg < br.pts.length - 1; seg++) {
          const segWidth = br.w * ([1.85, 1.25, 0.78][seg] || 0.7);
          for (let t = 0; t <= 1.001; t += 0.14) {
            const p = [0, 1, 2].map(i => lerp(br.pts[seg][i], br.pts[seg + 1][i], t));
            const hit = shadowHit(branchWorld(p), s);
            if (hit) {
              const q = proj(hit.p);
              if (prev && prev.surf === hit.surf.id) {
                const isGhostSurf = hit.surf.id === "west" || hit.surf.id === "south";
                const bAlpha = (0.44 * (1 - density * 0.40)) * (isGhostSurf ? 0.22 : 1);
                ctx.beginPath();
                ctx.moveTo(prev.x, prev.y);
                ctx.lineTo(q.x, q.y);
                ctx.strokeStyle = "rgba(68,66,64," + bAlpha.toFixed(3) + ")";
                ctx.lineWidth = segWidth;
                ctx.stroke();
              }
              prev = { x: q.x, y: q.y, surf: hit.surf.id };
              tally[hit.surf.id] = (tally[hit.surf.id] || 0) + 1;
              shadowCount++;
            } else {
              prev = null;
            }
          }
        }
      }

      // 叶片簇斑驳树影
      for (let i = 0; i < LEAVES.length; i++) {
        const lf = LEAVES[i];
        if (lf.th > density) continue;
        const hit = shadowHit(leafWorld(lf), s);
        if (!hit) continue;
        tally[hit.surf.id] = (tally[hit.surf.id] || 0) + 1;
        shadowCount++;
        const q = proj(hit.p);
        const penumbra = clamp(1 + hit.k * 0.036, 1, 1.38);
        const size = (lf.size * 1.30 * penumbra * cam.focal) / Math.max(q.z, 1);
        const isGhostSurf = hit.surf.id === "west" || hit.surf.id === "south";
        const alpha = clamp(0.16 + density * 0.30, 0, 0.48) * (isGhostSurf ? 0.22 : 1);
        const item = { x: q.x, y: q.y, size, alpha, sp: i & 3 };
        if (hit.surf.id === "bench") {
          benchBlobs.push(item);
        } else {
          ctx.globalAlpha = item.alpha;
          ctx.drawImage(shadowSprites[item.sp], q.x - size / 2, q.y - size / 2, size, size);
        }
      }
      ctx.restore();
    }

    /* 7. 长椅（白混凝土底座 + 温润橡木椅面 + 椅面树影） */
    drawBench(dayLight, patchAlpha, patches, benchBlobs, sun);

    /* 8. 静坐观影的人 */
    if (S.figure) drawFigure(dayLight);

    /* 9. 柔和体积日光光束（丁达尔天光感） */
    if (S.rays && sun.alt > 2 && patches.length) {
      const sc = skylightCorners();
      const mainPatch = patches.find(p => p.surf.id === "floor" || p.surf.id === "north") || patches[0];
      if (mainPatch && mainPatch.pts.length >= 3) {
        const scAvg = { x: S.skyX, y: S.skyY, z: ROOF };
        const pAvg = mainPatch.pts.reduce((a, p) => ({ x: a.x + p.x / mainPatch.pts.length, y: a.y + p.y / mainPatch.pts.length, z: a.z + p.z / mainPatch.pts.length }), { x: 0, y: 0, z: 0 });
        const spTop = sc.map(proj).sort((a, b) => a.x - b.x);
        const spBot = mainPatch.pts.map(proj).sort((a, b) => a.x - b.x);
        const beamGrad = ctx.createLinearGradient(proj(scAvg).x, proj(scAvg).y, proj(pAvg).x, proj(pAvg).y);
        const beamA = clamp(sun.alt / 45, 0.045, 0.11) * (1 - density * 0.22);
        beamGrad.addColorStop(0, "rgba(255,246,216," + (beamA * 1.2).toFixed(3) + ")");
        beamGrad.addColorStop(1, "rgba(255,240,196,0)");
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(spTop[0].x, spTop[0].y);
        ctx.lineTo(spTop[spTop.length - 1].x, spTop[spTop.length - 1].y);
        ctx.lineTo(spBot[spBot.length - 1].x, spBot[spBot.length - 1].y);
        ctx.lineTo(spBot[0].x, spBot[0].y);
        ctx.closePath();
        ctx.fillStyle = beamGrad;
        ctx.fill();
        ctx.restore();
      }
    }

    /* 10. 前景建筑剖切围护（去雾化：保持室内树影通透无遮挡，清晰表达 200mm 墙基与 2400mm 无框推拉玻璃门） */
    // 200mm 墙体地面剖切基座（西墙 + 南墙两侧墙垛）
    poly([{ x: -OUTER, y: -OUTER, z: 0.012 }, { x: -HALF, y: -OUTER, z: 0.012 }, { x: -HALF, y: HALF, z: 0.012 }, { x: -OUTER, y: HALF, z: 0.012 }], "rgba(182,175,162,0.72)", "rgba(92,84,72,0.52)", 0.9);
    poly([{ x: -OUTER, y: -OUTER, z: 0.012 }, { x: DOOR.x0, y: -OUTER, z: 0.012 }, { x: DOOR.x0, y: -HALF, z: 0.012 }, { x: -OUTER, y: -HALF, z: 0.012 }], "rgba(182,175,162,0.72)", "rgba(92,84,72,0.52)", 0.9);
    poly([{ x: DOOR.x1, y: -OUTER, z: 0.012 }, { x: OUTER, y: -OUTER, z: 0.012 }, { x: OUTER, y: -HALF, z: 0.012 }, { x: DOOR.x1, y: -HALF, z: 0.012 }], "rgba(182,175,162,0.72)", "rgba(92,84,72,0.52)", 0.9);

    // 极清透的剖切边界轮廓（不糊住室内画面）
    const clearVeil = "rgba(250,247,240,0.025)";
    const cutHair = "rgba(104,96,82,0.28)";
    poly([{ x: -HALF, y: -HALF, z: 0 }, { x: -HALF, y: HALF, z: 0 }, { x: -HALF, y: HALF, z: ROOF }, { x: -HALF, y: -HALF, z: ROOF }], clearVeil, cutHair, 0.85);
    poly([{ x: -HALF, y: -HALF, z: 0 }, { x: DOOR.x0, y: -HALF, z: 0 }, { x: DOOR.x0, y: -HALF, z: ROOF }, { x: -HALF, y: -HALF, z: ROOF }], clearVeil, cutHair, 0.85);
    poly([{ x: DOOR.x1, y: -HALF, z: 0 }, { x: HALF, y: -HALF, z: 0 }, { x: HALF, y: -HALF, z: ROOF }, { x: DOOR.x1, y: -HALF, z: ROOF }], clearVeil, cutHair, 0.85);

    // 2400mm 无框推拉玻璃门（通透超白玻璃 + 细微斜向建筑反光 + 嵌入式地轨）
    const doorMid = (DOOR.x0 + DOOR.x1) * 0.5;
    const doorPts = [
      { x: DOOR.x0, y: -HALF, z: 0.015 }, { x: DOOR.x1, y: -HALF, z: 0.015 },
      { x: DOOR.x1, y: -HALF, z: DOOR.h }, { x: DOOR.x0, y: -HALF, z: DOOR.h }
    ];
    polyGrad(
      doorPts,
      { x: DOOR.x0, y: -HALF, z: DOOR.h }, { x: DOOR.x1, y: -HALF, z: 0 },
      [
        [0, "rgba(182,212,226,0.08)"],
        [0.44, "rgba(255,255,255,0.02)"],
        [0.52, "rgba(240,250,255,0.16)"],
        [0.58, "rgba(182,212,226,0.04)"],
        [1, "rgba(176,204,218,0.09)"]
      ]
    );
    line3({ x: DOOR.x0, y: -HALF, z: 0.015 }, { x: DOOR.x1, y: -HALF, z: 0.015 }, "rgba(92,104,110,0.72)", 1.7);
    line3({ x: DOOR.x0, y: -HALF, z: DOOR.h }, { x: DOOR.x1, y: -HALF, z: DOOR.h }, "rgba(92,104,110,0.50)", 1.2);
    line3({ x: DOOR.x0, y: -HALF, z: 0.015 }, { x: DOOR.x0, y: -HALF, z: DOOR.h }, "rgba(110,130,140,0.50)", 1.0);
    line3({ x: DOOR.x1, y: -HALF, z: 0.015 }, { x: DOOR.x1, y: -HALF, z: DOOR.h }, "rgba(110,130,140,0.50)", 1.0);
    line3({ x: doorMid, y: -HALF, z: 0.015 }, { x: doorMid, y: -HALF, z: DOOR.h }, "rgba(130,152,164,0.46)", 1.0);
    line3({ x: doorMid + 0.06, y: -HALF, z: 0.92 }, { x: doorMid + 0.06, y: -HALF, z: 1.24 }, "rgba(74,78,80,0.58)", 1.5);

    for (const [cx, cy] of [[-HALF, -HALF], [HALF, -HALF], [-HALF, HALF]]) {
      line3({ x: cx, y: cy, z: 0.01 }, { x: cx, y: cy, z: ROOF }, "rgba(88,80,68,0.45)", 1.2);
    }

    /* 11. 200mm 厚屋面板与 1200×1200 天窗深井（总高 2.8m） */
    const sx0 = S.skyX - SKY, sx1 = S.skyX + SKY, sy0 = S.skyY - SKY, sy1 = S.skyY + SKY;

    // 11a. 天窗 200mm 深井内侧壁面（实心石灰批荡，按真实太阳方向分明暗）
    const soffitCol = (nx, ny) => {
      const lit = sun.alt > 0 ? clamp(nx * s.x + ny * s.y, -0.4, 1) : 0;
      const f = 0.80 + 0.20 * lit;
      return rgb([244 * f, 239 * f, 229 * f], kOut);
    };
    poly([
      { x: sx0, y: sy1, z: ROOF }, { x: sx1, y: sy1, z: ROOF },
      { x: sx1, y: sy1, z: TOTAL_H }, { x: sx0, y: sy1, z: TOTAL_H }
    ], soffitCol(0, -1), "rgba(86,78,66,0.42)", 0.9);
    poly([
      { x: sx1, y: sy0, z: ROOF }, { x: sx1, y: sy1, z: ROOF },
      { x: sx1, y: sy1, z: TOTAL_H }, { x: sx1, y: sy0, z: TOTAL_H }
    ], soffitCol(-1, 0), "rgba(86,78,66,0.42)", 0.9);

    // 11b. 屋面板顶面（轻盈半透明白膜，兼顾室内透视与实体屋顶存在感）
    const roofTopFill = "rgba(246,242,233," + (0.26 + 0.16 * dayLight).toFixed(3) + ")";
    const roofQuad = (x0, y0, x1, y1, z) => poly(
      [{ x: x0, y: y0, z }, { x: x1, y: y0, z }, { x: x1, y: y1, z }, { x: x0, y: y1, z }],
      roofTopFill
    );
    roofQuad(-OUTER, -OUTER, OUTER, sy0, TOTAL_H);
    roofQuad(-OUTER, sy1, OUTER, OUTER, TOTAL_H);
    roofQuad(-OUTER, sy0, sx0, sy1, TOTAL_H);
    roofQuad(sx1, sy0, OUTER, sy1, TOTAL_H);

    // 屋面板南侧与西侧 200mm 檐口立边（干净实色建筑檐口）
    poly(
      [{ x: -OUTER, y: -OUTER, z: ROOF }, { x: OUTER, y: -OUTER, z: ROOF }, { x: OUTER, y: -OUTER, z: TOTAL_H }, { x: -OUTER, y: -OUTER, z: TOTAL_H }],
      rgba([234, 228, 217], kOut, 0.88), "rgba(82,74,62,0.58)", 1.1
    );
    poly(
      [{ x: -OUTER, y: -OUTER, z: ROOF }, { x: -OUTER, y: OUTER, z: ROOF }, { x: -OUTER, y: OUTER, z: TOTAL_H }, { x: -OUTER, y: -OUTER, z: TOTAL_H }],
      rgba([214, 207, 194], kOut, 0.86), "rgba(82,74,62,0.58)", 1.1
    );
    poly(
      [{ x: -OUTER, y: -OUTER, z: TOTAL_H }, { x: OUTER, y: -OUTER, z: TOTAL_H }, { x: OUTER, y: OUTER, z: TOTAL_H }, { x: -OUTER, y: OUTER, z: TOTAL_H }],
      null, "rgba(80,72,60,0.62)", 1.2
    );

    // 11c. 齐平屋面的 1200×1200 净透光双层玻璃天窗（深灰铝框设于井口外缘，保证净透光口与算法一致）
    const skyTopCorners = [
      { x: sx0, y: sy0, z: TOTAL_H }, { x: sx1, y: sy0, z: TOTAL_H },
      { x: sx1, y: sy1, z: TOTAL_H }, { x: sx0, y: sy1, z: TOTAL_H }
    ];
    poly([
      { x: sx0 - 0.045, y: sy0 - 0.045, z: TOTAL_H },
      { x: sx1 + 0.045, y: sy0 - 0.045, z: TOTAL_H },
      { x: sx1 + 0.045, y: sy1 + 0.045, z: TOTAL_H },
      { x: sx0 - 0.045, y: sy1 + 0.045, z: TOTAL_H }
    ], null, "rgba(52,50,46,0.88)", 2.0);
    polyGrad(
      skyTopCorners,
      { x: sx0, y: sy0, z: TOTAL_H }, { x: sx1, y: sy1, z: TOTAL_H },
      [
        [0, "rgba(176,208,226," + (0.22 + 0.16 * dayLight).toFixed(3) + ")"],
        [0.48, "rgba(250,253,255," + (0.16 + 0.14 * dayLight).toFixed(3) + ")"],
        [1, "rgba(162,196,216," + (0.20 + 0.16 * dayLight).toFixed(3) + ")"]
      ],
      "rgba(66,64,60,0.68)", 1.1
    );
    poly(skylightCorners(), null, "rgba(88,80,66,0.48)", 1.0);

    /* 12. 精细太阳光线示意线 */
    if (S.rays && sun.alt > 0) {
      ctx.save();
      ctx.setLineDash([4, 6]);
      for (const c of skyTopCorners) {
        const far = { x: c.x + s.x * 4.2, y: c.y + s.y * 4.2, z: c.z + s.z * 4.2 };
        line3(c, far, "rgba(210,162,72,0.28)", 0.95);
      }
      ctx.setLineDash([]);
      let drawn = 0;
      for (const lf of LEAVES) {
        if (drawn >= 4) break;
        if (lf.th > density || lf.th < density - 0.25) continue;
        const L = leafWorld(lf), hit = shadowHit(L, s);
        if (!hit) continue;
        line3(L, hit.p, "rgba(210,162,72,0.26)", 0.85);
        drawn++;
      }
      ctx.restore();
    }

    /* 13. 西南墙外既有落叶树（前景） */
    drawTree(sun, density, dayLight);

    /* 14. 建筑引线标注 */
    if (S.labels) drawLabels();

    /* 15. 极淡画幅边缘暗角 */
    const vig = ctx.createRadialGradient(W * 0.52, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vig.addColorStop(0, "rgba(44,38,30,0)");
    vig.addColorStop(1, "rgba(44,38,30,0.08)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    if (!K._suppressAfterRender && typeof K.onAfterRender === "function") {
      K.onAfterRender({ sun, patches, tally, shadowCount, density });
    }
    drawPlan(sun, density);
  }

  function resize() {
    const r = cv.parentElement.getBoundingClientRect();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(300, r.width);
    H = Math.max(260, r.height);
    cv.width = W * DPR;
    cv.height = H * DPR;
    render();
  }

  // 按指定逻辑分辨率导出超清无裁切帧（手机端点击导出同样获得桌面级印刷锐度）
  function snapshot(targetW, targetH, opts) {
    const S = K.state;
    const prevW = W, prevH = H, prevDPR = DPR;
    const prevLabels = S.labels, prevDist = S.dist, prevDay = S.day;
    const prevSuppress = K._suppressAfterRender;
    const out = document.createElement("canvas");
    out.width = targetW;
    out.height = targetH;
    try {
      K._suppressAfterRender = true;
      if (opts && opts.day !== undefined) S.day = opts.day;
      if (opts && opts.labels !== undefined) S.labels = opts.labels;
      if (opts && opts.distScale !== undefined) S.dist = prevDist * opts.distScale;
      W = targetW;
      H = targetH;
      DPR = 1;
      cv.width = targetW;
      cv.height = targetH;
      render();
      out.getContext("2d").drawImage(cv, 0, 0, targetW, targetH);
    } finally {
      S.day = prevDay;
      S.labels = prevLabels;
      S.dist = prevDist;
      K._suppressAfterRender = prevSuppress;
      W = prevW;
      H = prevH;
      DPR = prevDPR;
      cv.width = Math.round(prevW * prevDPR);
      cv.height = Math.round(prevH * prevDPR);
      render();
    }
    return out;
  }

  K.renderer = { canvas: cv, planCanvas: plan, render, drawPlan, resize, snapshot };
})(window);

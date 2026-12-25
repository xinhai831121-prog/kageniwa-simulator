(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { TREE } = K.const;
  const { clamp, lerp, mulberry32 } = K.util;

  /* ============ 季节：树冠疏密与叶色 ============ */
  const DENSITY_KEYS = [
    [1, 0.06], [45, 0.06], [74, 0.13], [105, 0.46], [135, 0.80],
    [166, 0.97], [196, 1], [227, 1], [258, 0.92], [288, 0.72],
    [319, 0.38], [349, 0.12], [365, 0.06]
  ];

  function canopyDensity(day) {
    for (let i = 0; i < DENSITY_KEYS.length - 1; i++) {
      const [d0, v0] = DENSITY_KEYS[i], [d1, v1] = DENSITY_KEYS[i + 1];
      if (day >= d0 && day <= d1) {
        const t = (day - d0) / (d1 - d0);
        return lerp(v0, v1, t * t * (3 - 2 * t));
      }
    }
    return 0.06;
  }

  function seasonInfo(day) {
    if (day >= 60 && day < 152) return { name: "春", desc: "新叶初展" };
    if (day >= 152 && day < 244) return { name: "夏", desc: "浓荫蔽日" };
    if (day >= 244 && day < 335) return { name: "秋", desc: "叶色转赭 · 渐落" };
    return { name: "冬", desc: "裸枝 · 影淡而清" };
  }

  const LEAF_PALETTES = {
    spring: [[122, 168, 84], [142, 182, 96], [104, 150, 74], [160, 196, 112], [92, 138, 70]],
    summer: [[74, 116, 58], [88, 132, 66], [62, 102, 50], [102, 146, 78], [54, 92, 46]],
    autumn: [[186, 116, 52], [204, 140, 62], [164, 92, 44], [216, 164, 84], [146, 80, 40]],
    winter: [[138, 106, 74], [120, 92, 64], [150, 120, 86], [110, 84, 58], [128, 98, 68]]
  };

  function leafPalette(day) {
    const anchors = [[15, "winter"], [105, "spring"], [196, "summer"], [288, "autumn"], [349, "winter"], [380, "winter"]];
    let d = day;
    if (d < 15) d += 365;
    for (let i = 0; i < anchors.length - 1; i++) {
      const [d0, k0] = anchors[i], [d1, k1] = anchors[i + 1];
      if (d >= d0 && d <= d1) {
        const t = clamp((d - d0) / (d1 - d0), 0, 1);
        const A = LEAF_PALETTES[k0], B = LEAF_PALETTES[k1];
        return A.map((c, j) => [0, 1, 2].map(ch => Math.round(lerp(c[ch], B[j][ch], t))));
      }
    }
    return LEAF_PALETTES.winter;
  }

  /* ============ 树：枝与叶（种子随机，形态固定） ============ */
  const rng = mulberry32(20261225);
  const LEAVES = [];
  for (let i = 0; i < 760; i++) {
    let u;
    do {
      u = [rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1];
    } while (u[0] * u[0] + u[1] * u[1] + u[2] * u[2] > 1);
    const r = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]) || 1;
    const push = 0.55 + 0.45 * r;
    LEAVES.push({
      u: [(u[0] / r) * push * r, (u[1] / r) * push * r, (u[2] / r) * push * r],
      th: rng(),
      size: 0.14 + rng() * 0.17,
      ci: (rng() * 5) | 0,
      shade: 0.82 + rng() * 0.36
    });
  }

  const BRANCHES = [];
  for (let i = 0; i < 26; i++) {
    const az = rng() * Math.PI * 2;
    const up = 0.25 + rng() * 0.75;
    const rad = 0.45 + rng() * 0.55;
    const end = [
      Math.cos(az) * rad * Math.sqrt(1 - up * up * 0.55),
      Math.sin(az) * rad * Math.sqrt(1 - up * up * 0.55),
      -0.15 + up * 1.05
    ];
    const mid = [
      end[0] * 0.45 + (rng() - 0.5) * 0.16,
      end[1] * 0.45 + (rng() - 0.5) * 0.16,
      -0.72 + (end[2] + 0.72) * 0.45
    ];
    const twig = [
      end[0] + (rng() - 0.5) * 0.3,
      end[1] + (rng() - 0.5) * 0.3,
      Math.min(end[2] + 0.08 + rng() * 0.16, 0.9)
    ];
    BRANCHES.push({ pts: [[0, 0, -1.06], mid, end, twig], w: 0.7 + rng() * 0.9 });
  }

  function canopyCenter() {
    const S = K.state;
    return { x: TREE.x, y: TREE.y, z: S.treeH - S.canopyR * 0.55 };
  }

  function canopyRadii() {
    const S = K.state;
    return { x: S.canopyR, y: S.canopyR, z: S.canopyR * 0.72 };
  }

  function leafWorld(lf) {
    const c = canopyCenter(), r = canopyRadii();
    return { x: c.x + lf.u[0] * r.x, y: c.y + lf.u[1] * r.y, z: c.z + lf.u[2] * r.z };
  }

  function branchWorld(p) {
    const c = canopyCenter(), r = canopyRadii();
    return { x: c.x + p[0] * r.x, y: c.y + p[1] * r.y, z: c.z + p[2] * r.z };
  }

  K.tree = {
    LEAVES,
    BRANCHES,
    canopyDensity,
    seasonInfo,
    leafPalette,
    canopyCenter,
    canopyRadii,
    leafWorld,
    branchWorld
  };
})(window);

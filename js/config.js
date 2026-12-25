(function (root) {
  "use strict";
  const K = (root.Kageniwa = root.Kageniwa || {});

  /* ============ 状态 ============ */
  K.state = {
    day: 288,            // 10月15日
    time: 13.5,          // 13:30（真太阳时）
    lat: 30.6,           // 武汉
    treeH: 5.6,
    canopyR: 1.8,
    skyX: -0.4,
    skyY: -0.4,
    rays: true,
    labels: true,
    figure: true,
    yaw: -0.05,
    pitch: 0.30,
    dist: 13.4,
    playing: null        // 'day' | 'year' | null
  };

  /* ============ 建筑常量（严格对照方案图纸尺寸） ============ */
  K.const = {
    ROOF: 2.6,           // 室内净高 2600 mm
    SLAB_T: 0.2,         // 屋面板厚 200 mm
    TOTAL_H: 2.8,        // 整体高度 2.8 m（2600 净高 + 200 屋面板）
    WALL_T: 0.2,         // 墙厚 200 mm
    HALF: 2.0,           // 庭院内净 4000 × 4000 mm（半边 2.0 m）
    SKY: 0.6,            // 天窗 1200 × 1200 mm（半边 0.6 m）
    DOOR: { x0: -0.6, x1: 1.8, h: 2.6 }, // 南侧入口：2400 mm 宽无框推拉玻璃门，通向室外碎石露台
    TREE: { x: -2.95, y: -2.95 },        // 西南墙外既有落叶树
    BENCH: { x0: 0.0, x1: 1.8, y0: 1.52, y1: 1.97, h: 0.45 }, // 1800 × 450 mm，高 450 mm
    D2R: Math.PI / 180,
    R2D: 180 / Math.PI
  };

  /* ============ 通用工具 ============ */
  const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  K.util = {
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    mulberry32(a) {
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    fmtDate(day) {
      let d = Math.round(day);
      for (let m = 0; m < 12; m++) {
        if (d <= MONTH_DAYS[m]) return (m + 1) + "月" + d + "日";
        d -= MONTH_DAYS[m];
      }
      return "12月31日";
    },
    fmtTime(t) {
      let mins = Math.round((((t % 24) + 24) % 24) * 60);
      if (mins >= 1440) mins = 0;
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
    },
    compass(az) {
      const names = ["正北", "东北", "正东", "东南", "正南", "西南", "正西", "西北"];
      return names[Math.round((((az % 360) + 360) % 360) / 45) % 8];
    }
  };
})(window);

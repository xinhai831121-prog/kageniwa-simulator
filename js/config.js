(function (root) {
  "use strict";
  const K = (root.Kageniwa = root.Kageniwa || {});

  /* ============ 唯一空间几何基准（所有图纸与模拟共享） ============
   * 原点 (0, 0, 0)：4000 × 4000 mm 室内净地坪中心（±0.00）
   * 坐标轴：+X 东，+Y 北，+Z 上（单位：m）
   * 室内内净：x ∈ [-2.00, +2.00]，y ∈ [-2.00, +2.00]（4000 × 4000 mm，16.0 m²）
   * 建筑外皮（含 200 mm 石灰白墙）：x ∈ [-2.20, +2.20]，y ∈ [-2.20, +2.20]（4400 × 4400 mm）
   * 高度：室内净高 2.60 m（z = 2.60）+ 屋面板 0.20 m = 整体高 2.80 m（z = 2.80）
   * 天窗 1200 × 1200 mm 净透光洞口（齐平铝框设于井口外缘）：中心默认 (-0.40, -0.40)，即 x ∈ [-1.00, +0.20], y ∈ [-1.00, +0.20]
   * 长椅 1800 × 450 mm，高 450 mm：靠北墙东段 x ∈ [0.00, +1.80], y ∈ [+1.52, +1.97], z = 0.45
   * 南入口 2400 mm 无框推拉玻璃门：南墙 y = -2.00，x ∈ [-0.60, +1.80]，高 2.60 m
   * 既有落叶树（概念基准，非实测场地）：树干 (-3.50, -3.50, 0)，距西南建筑外角 (-2.20, -2.20) 直线距离 1.84 m
   *   → 位于概念模型 R = 1.80 m 树冠滴水线圆外（实际施工 RPZ 与基础边界须依现场树木测绘及根区评估核定）
   * =============================================================== */

  /* ============ 状态 ============ */
  K.state = {
    day: 288,            // 10月15日
    time: 14.0,          // 14:00（真太阳时，基准几何下长椅树影覆盖峰值）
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
    dist: 14.4,
    playing: null        // 'day' | 'year' | null
  };

  /* ============ 建筑常量 ============ */
  K.const = {
    ROOF: 2.6,           // 室内净高 2600 mm
    SLAB_T: 0.2,         // 屋面板厚 200 mm（同时参与光学天窗井壁遮挡求交）
    TOTAL_H: 2.8,        // 整体高度 2.8 m（2600 净高 + 200 屋面板）
    WALL_T: 0.2,         // 墙厚 200 mm
    HALF: 2.0,           // 庭院内净 4000 × 4000 mm（半边 2.0 m）
    SKY: 0.6,            // 天窗 1200 × 1200 mm（半边 0.6 m）
    DOOR: { x0: -0.6, x1: 1.8, h: 2.6 }, // 南侧入口：2400 mm 宽无框推拉玻璃门，通向室外碎石露台
    TREE: { x: -3.50, y: -3.50 },        // 西南墙外既有落叶树（距外墙角 1.84 m > 1.80 m 滴水线）
    BENCH: { x0: 0.0, x1: 1.8, y0: 1.52, y1: 1.97, h: 0.45 }, // 1800 × 450 mm，高 450 mm，北墙东段
    D2R: Math.PI / 180,
    R2D: 180 / Math.PI
  };

  /* ============ 通用工具 ============ */
  const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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
    fmtDateEn(day) {
      let d = Math.round(day);
      for (let m = 0; m < 12; m++) {
        if (d <= MONTH_DAYS[m]) return MONTH_EN[m] + " " + d;
        d -= MONTH_DAYS[m];
      }
      return "Dec 31";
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
    },
    compassEn(az) {
      const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
      return names[Math.round((((az % 360) + 360) % 360) / 45) % 8];
    }
  };
})(window);

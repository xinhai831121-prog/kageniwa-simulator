(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { fmtDate, fmtTime, compass } = K.util;
  const { sunPos, sunriseSunset } = K.solar;
  const { canopyDensity, seasonInfo } = K.tree;
  const { lightPatch, benchSun, shadowWindow } = K.geometry;
  const { planCanvas, snapshot, render } = K.renderer;

  const SERIF = '"Noto Serif SC","Songti SC","STSong","SimSun",serif';
  const SANS = '"Noto Sans SC",-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';

  const C = {
    bg: "#f7f4ee",
    panel: "#fdfbf6",
    ink: "#262420",
    ink2: "#6b655a",
    ink3: "#8a8376",
    line: "#d7cfbe",
    accent: "#7a5c2e",
    green: "#4a5d43"
  };

  function cityLabel(lat) {
    if (Math.abs(lat - 30.6) < 0.05) return "武汉 · 北纬 30.6°";
    if (Math.abs(lat - 35.7) < 0.05) return "东京 · 北纬 35.7°";
    if (Math.abs(lat - 57.0) < 0.05) return "里加 · 北纬 57.0°";
    return "北纬 " + lat.toFixed(1) + "°";
  }

  function skyOffsetText(v, neg, pos) {
    if (Math.abs(v) < 0.05) return "居中";
    return (v < 0 ? neg : pos) + " " + Math.abs(v).toFixed(1) + " m";
  }

  function downloadCanvas(out, filename) {
    out.toBlob(blob => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, "image/png");
  }

  function drawPlateHeader(g, W, padX, titleRight, subtitleRight) {
    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, 152);

    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillStyle = C.ink;
    g.font = "900 54px " + SERIF;
    g.fillText("影庭", padX, 90);

    const kW = g.measureText("影庭").width;
    g.fillStyle = C.ink2;
    g.font = "600 22px " + SANS;
    g.fillText("K A G E N I W A", padX + kW + 24, 86);

    g.fillStyle = C.ink3;
    g.font = "500 20px " + SERIF;
    g.fillText("木は外にある。庭に招くのは、影だけ。", padX + kW + 258, 86);

    g.textAlign = "right";
    g.fillStyle = C.ink;
    g.font = "600 24px " + SERIF;
    g.fillText(titleRight, W - padX, 72);

    g.fillStyle = C.ink2;
    g.font = "400 18px " + SANS;
    g.fillText(subtitleRight, W - padX, 100);

    g.strokeStyle = C.line;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(padX, 128);
    g.lineTo(W - padX, 128);
    g.stroke();
  }

  function drawCornerMarks(g, x, y, w, h) {
    g.strokeStyle = "#9c9382";
    g.lineWidth = 1.8;
    g.strokeRect(x, y, w, h);
    const l = 15;
    g.strokeStyle = C.ink;
    g.lineWidth = 2.6;
    const drawCorner = (cx, cy, dx, dy) => {
      g.beginPath();
      g.moveTo(cx + dx * l, cy);
      g.lineTo(cx, cy);
      g.lineTo(cx, cy + dy * l);
      g.stroke();
    };
    drawCorner(x, y, 1, 1);
    drawCorner(x + w, y, -1, 1);
    drawCorner(x, y + h, 1, -1);
    drawCorner(x + w, y + h, -1, -1);
  }

  function drawPill(g, x, y, text, alignRight) {
    g.font = "500 16.5px " + SANS;
    const tw = g.measureText(text).width;
    const pw = tw + 28, ph = 36;
    const bx = alignRight ? x - pw : x;
    g.fillStyle = "rgba(38,36,32,0.74)";
    g.beginPath();
    if (g.roundRect) g.roundRect(bx, y, pw, ph, 18);
    else g.rect(bx, y, pw, ph);
    g.fill();
    g.fillStyle = "#f4efe4";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(text, bx + 14, y + ph * 0.5 + 0.5);
  }

  /* ============ 1. 导出单帧方案册分析图 (2400 × 1620) ============ */
  function exportAnalysis() {
    const S = K.state;
    render();

    const sun = sunPos(S.lat, S.day, S.time);
    const rs = sunriseSunset(S.lat, S.day);
    const density = canopyDensity(S.day);
    const season = seasonInfo(S.day);
    const bench = benchSun(sun.s, density);
    const patches = lightPatch(sun.s);
    const patchArea = patches.filter(p => p.surf.id !== "bench").reduce((a, p) => a + p.area, 0);
    const patchNames = patches.filter(p => p.area > 0.03).map(p => p.surf.name);
    const win = shadowWindow();
    const azDeg = (((sun.az % 360) + 360) % 360);

    const W = 2400, H = 1620, padX = 88;
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const g = out.getContext("2d");

    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#e2dacb";
    g.lineWidth = 2;
    g.strokeRect(28, 28, W - 56, H - 56);

    drawPlateHeader(
      g, W, padX,
      "太阳与树影分析图",
      "SOLAR & SHADOW ANALYSIS  ·  " + cityLabel(S.lat)
    );

    // 左侧主透视图（按精确 1620×1090 原生分辨率无裁切直出）
    const mainX = padX, mainY = 172, mainW = 1620, mainH = 1090;
    const mainImg = snapshot(mainW, mainH, { labels: false, distScale: 1.04 });
    g.drawImage(mainImg, mainX, mainY, mainW, mainH);
    drawCornerMarks(g, mainX, mainY, mainW, mainH);

    // 主图左下角极简时间角度水印徽章（不遮挡树冠与室内树影）
    drawPill(
      g, mainX + 24, mainY + mainH - 60,
      fmtDate(S.day) + " " + fmtTime(S.time) + " (真太阳时)  ·  α " + sun.alt.toFixed(1) + "°  ·  A " + azDeg.toFixed(0) + "° " + compass(sun.az),
      false
    );

    // 右侧数据卡片
    const sideX = mainX + mainW + 48;
    const sideW = W - padX - sideX;
    g.fillStyle = C.panel;
    g.fillRect(sideX, mainY, sideW, mainH);
    g.strokeStyle = C.line;
    g.lineWidth = 1.6;
    g.strokeRect(sideX, mainY, sideW, mainH);

    const planSize = 376;
    const planX = sideX + (sideW - planSize) / 2;
    const planY = mainY + 34;
    g.drawImage(planCanvas, planX, planY, planSize, planSize);
    g.strokeStyle = C.line;
    g.lineWidth = 1.5;
    g.strokeRect(planX, planY, planSize, planSize);

    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = C.ink2;
    g.font = "500 17px " + SANS;
    g.fillText("平面与太阳方位（上北下南）· 比例示意", sideX + sideW / 2, planY + planSize + 30);

    const rows = [
      ["日期 · 时刻", fmtDate(S.day) + "  " + fmtTime(S.time) + "（真太阳时）"],
      ["地点纬度", cityLabel(S.lat)],
      ["太阳高度角", sun.alt.toFixed(1) + "°（赤纬 " + sun.decl.toFixed(1) + "°）"],
      ["太阳方位角", azDeg.toFixed(0) + "° " + compass(sun.az) + "（自正北顺时针）"],
      ["长椅树影覆盖", sun.alt <= 0 ? "夜间无直射" : Math.round(bench.tree * 100) + "%（直射 " + Math.round(bench.direct * 100) + "%）"],
      ["直射光斑面积", sun.alt <= 0 ? "—" : patchArea.toFixed(2) + " m²" + (patchNames.length ? "（" + patchNames.join("/") + "）" : "")],
      ["日出 / 日落", rs.rise !== undefined ? fmtTime(rs.rise) + " – " + fmtTime(rs.set) + "（" + rs.len.toFixed(1) + " h）" : "—"],
      ["季节与树冠", season.name + " · 疏密 " + Math.round(density * 100) + "%（" + season.desc + "）"],
      ["树高 / 冠半径", S.treeH.toFixed(1) + " m / " + S.canopyR.toFixed(1) + " m"],
      ["天窗偏移", skyOffsetText(S.skyX, "偏西", "偏东") + " · " + skyOffsetText(S.skyY, "偏南", "偏北")],
      ["今日树影入庭", win, true]
    ];

    let ry = planY + planSize + 64;
    const rowH = 51;
    g.textBaseline = "middle";
    for (let i = 0; i < rows.length; i++) {
      const [k, v, highlight] = rows[i];
      g.strokeStyle = "#e6dfd2";
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(sideX + 28, ry);
      g.lineTo(sideX + sideW - 28, ry);
      g.stroke();

      const midY = ry + rowH * 0.5;
      g.textAlign = "left";
      g.fillStyle = C.ink2;
      g.font = "400 18px " + SANS;
      g.fillText(k, sideX + 30, midY);

      g.textAlign = "right";
      g.fillStyle = highlight ? C.accent : C.ink;
      g.font = (highlight ? "700 21px " : "600 19px ") + SANS;
      g.fillText(v, sideX + sideW - 30, midY);
      ry += rowH;
    }

    // 底部参数水印条
    const footY = mainY + mainH + 46;
    g.strokeStyle = C.line;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(padX, footY);
    g.lineTo(W - padX, footY);
    g.stroke();

    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillStyle = C.ink;
    g.font = "700 32px " + SERIF;
    g.fillText(
      fmtDate(S.day) + " · " + fmtTime(S.time) + "   |   " +
      cityLabel(S.lat) + "   |   太阳高度角 " + sun.alt.toFixed(1) + "°   |   方位角 " + azDeg.toFixed(0) + "° " + compass(sun.az),
      padX, footY + 62
    );

    g.fillStyle = C.ink2;
    g.font = "400 18.5px " + SANS;
    g.fillText(
      "庭院 4×4 m · 墙厚 200 mm · 净高 2.6 m + 屋面板 0.2 m = 总高 2.8 m · 天窗 1200×1200 mm · 长椅 1800×450 mm（H 450）· 2400 mm 无框推拉玻璃门 · 室内抛光混凝土 / 室外碎石露台 · 既有落叶树",
      padX, footY + 114
    );

    g.fillStyle = C.ink3;
    g.font = "400 17.5px " + SANS;
    g.fillText("计算模型：δ = 23.44°·sin(360°(284+N)/365)，H = 15°×(真太阳时−12)，光线与天窗及庭内表面逐点求交。", padX, footY + 158);
    g.textAlign = "right";
    g.fillStyle = C.green;
    g.font = "600 17.5px " + SANS;
    g.fillText("纯天文与几何模拟 · 非 AI 生成（可直接作为方案科学依据）", W - padX, footY + 158);

    const fname = "kageniwa-analysis-" + fmtDate(S.day) + "-" + fmtTime(S.time).replace(":", "") + "-lat" + S.lat.toFixed(1) + ".png";
    downloadCanvas(out, fname);
  }

  /* ============ 2. 导出四季对比图（2×2 四宫格，2400 × 1780） ============ */
  function exportFourSeasons() {
    const S = K.state;
    const savedPlaying = S.playing;
    S.playing = null;

    const seasons = [
      { idx: "01", title: "春分", en: "SPRING EQUINOX", day: 80 },
      { idx: "02", title: "夏至", en: "SUMMER SOLSTICE", day: 172 },
      { idx: "03", title: "秋分", en: "AUTUMN EQUINOX", day: 266 },
      { idx: "04", title: "冬至", en: "WINTER SOLSTICE", day: 355 }
    ];

    const W = 2400, H = 1780, padX = 88, gapX = 48, gapY = 42;
    const cellW = Math.round((W - padX * 2 - gapX) / 2); // 1088
    const imgH = 562;
    const capH = 104;
    const cellH = imgH + capH;
    const startY = 166;

    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const g = out.getContext("2d");

    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#e2dacb";
    g.lineWidth = 2;
    g.strokeRect(28, 28, W - 56, H - 56);

    drawPlateHeader(
      g, W, padX,
      "四季光影对比分析（" + fmtTime(S.time) + " 真太阳时）",
      "FOUR-SEASON COMPARISON  ·  " + cityLabel(S.lat)
    );

    let summerNoShadow = false;
    for (let i = 0; i < seasons.length; i++) {
      const se = seasons[i];
      // 按精确格子尺寸并略拉远相机（1.12×），确保四季完整树冠留有天空呼吸感、绝不切顶
      const panelImg = snapshot(cellW, imgH, { day: se.day, labels: false, distScale: 1.12 });

      const prevDay = S.day;
      S.day = se.day;
      const sun = sunPos(S.lat, S.day, S.time);
      const dens = canopyDensity(S.day);
      const bench = benchSun(sun.s, dens);
      const win = shadowWindow();
      S.day = prevDay;

      const azDeg = (((sun.az % 360) + 360) % 360);
      const noSh = win === "今日树影不入庭";
      if (se.day === 172 && noSh) summerNoShadow = true;

      const col = i % 2;
      const row = (i / 2) | 0;
      const x = padX + col * (cellW + gapX);
      const y = startY + row * (cellH + gapY);

      g.fillStyle = C.panel;
      g.fillRect(x, y, cellW, cellH);
      g.drawImage(panelImg, x, y, cellW, imgH);

      // 将节气徽章放在右上角留白天空处，彻底避开树冠枝叶
      drawPill(g, x + cellW - 20, y + 18, se.idx + "  " + fmtDate(se.day) + " · " + fmtTime(S.time), true);

      g.strokeStyle = C.line;
      g.lineWidth = 1.6;
      g.strokeRect(x, y, cellW, cellH);
      g.beginPath();
      g.moveTo(x, y + imgH);
      g.lineTo(x + cellW, y + imgH);
      g.stroke();

      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.fillStyle = C.ink;
      g.font = "700 28px " + SERIF;
      g.fillText(se.idx + "  " + se.title + " · " + fmtDate(se.day), x + 24, y + imgH + 42);

      g.fillStyle = C.ink3;
      g.font = "500 15px " + SANS;
      g.fillText(se.en, x + 24, y + imgH + 76);

      g.textAlign = "right";
      g.fillStyle = C.ink;
      g.font = "600 21px " + SANS;
      g.fillText(
        "α " + sun.alt.toFixed(1) + "°   ·   A " + azDeg.toFixed(0) + "° " + compass(sun.az) + "   ·   疏密 " + Math.round(dens * 100) + "%",
        x + cellW - 24, y + imgH + 40
      );

      g.fillStyle = noSh ? C.accent : C.ink2;
      g.font = (noSh ? "700 19px " : "500 18.5px ") + SANS;
      const winLabel = noSh ? "全天树影不入庭（盛夏自成阴凉）" : "今日入庭：" + win;
      g.fillText(
        "长椅树影 " + Math.round(bench.tree * 100) + "%   ·   " + winLabel,
        x + cellW - 24, y + imgH + 76
      );
    }

    S.playing = savedPlaying;
    render();

    const footY = startY + cellH * 2 + gapY + 26;
    g.strokeStyle = C.line;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(padX, footY);
    g.lineTo(W - padX, footY);
    g.stroke();

    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillStyle = C.ink;
    g.font = "600 23px " + SERIF;
    const conclusion = summerNoShadow
      ? "验证结论：盛夏太阳偏高偏西北，西南墙外落叶树影全天不入庭（庭院自成阴凉）；春分、秋分、冬至午后树影如约登场。"
      : "固定视角与时刻（" + fmtTime(S.time) + " 真太阳时），对比同一 4×4 m 空间原型在四季日照角与树冠疏密下的真实光影演替。";
    g.fillText(conclusion, padX, footY + 56);

    g.fillStyle = C.ink2;
    g.font = "400 17.5px " + SANS;
    g.fillText(
      "参数基准：庭院 4×4 m · 总高 2.8 m（净高 2.6 + 屋面板 0.2）· 天窗 1200×1200（" +
      skyOffsetText(S.skyX, "偏西", "偏东") + " / " + skyOffsetText(S.skyY, "偏南", "偏北") +
      "）· 树高 " + S.treeH.toFixed(1) + " m · 冠半径 " + S.canopyR.toFixed(1) + " m · " + cityLabel(S.lat),
      padX, footY + 100
    );

    g.textAlign = "right";
    g.fillStyle = C.green;
    g.font = "600 17.5px " + SANS;
    g.fillText("纯天文与几何模拟 · 非 AI 生成", W - padX, footY + 100);

    const fname = "kageniwa-4seasons-" + fmtTime(S.time).replace(":", "") + "-lat" + S.lat.toFixed(1) + ".png";
    downloadCanvas(out, fname);
  }

  K.exporter = { exportAnalysis, exportFourSeasons };
})(window);

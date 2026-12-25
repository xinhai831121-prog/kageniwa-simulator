(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { fmtDate, fmtDateEn, fmtTime, compass, compassEn } = K.util;
  const { sunPos, sunriseSunset } = K.solar;
  const { canopyDensity, seasonInfo } = K.tree;
  const { lightPatch, benchSun, shadowWindow } = K.geometry;
  const { planCanvas, snapshot, drawPlan, render } = K.renderer;

  const SERIF_ZH = '"Noto Serif SC","Songti SC","STSong","SimSun",serif';
  const SANS_ZH = '"Noto Sans SC",-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  const SERIF_EN = 'Georgia,"Times New Roman",serif';
  const SANS_EN = '"Segoe UI","Helvetica Neue",Arial,sans-serif';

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

  function cityLabel(lat, isEn) {
    if (Math.abs(lat - 30.6) < 0.05) return isEn ? "Wuhan · 30.6°N" : "武汉 · 北纬 30.6°";
    if (Math.abs(lat - 35.7) < 0.05) return isEn ? "Tokyo · 35.7°N" : "东京 · 北纬 35.7°";
    if (Math.abs(lat - 57.0) < 0.05) return isEn ? "Riga · 57.0°N" : "里加 · 北纬 57.0°";
    return (isEn ? "" : "北纬 ") + lat.toFixed(1) + "°N";
  }

  function skyOffsetText(v, negZh, posZh, negEn, posEn, isEn) {
    if (Math.abs(v) < 0.05) return isEn ? "Centered" : "居中";
    const dir = v < 0 ? (isEn ? negEn : negZh) : (isEn ? posEn : posZh);
    return isEn ? Math.abs(v).toFixed(1) + " m " + dir : dir + " " + Math.abs(v).toFixed(1) + " m";
  }

  function seasonEn(day) {
    if (day >= 60 && day < 152) return { name: "Spring", desc: "new foliage" };
    if (day >= 152 && day < 244) return { name: "Summer", desc: "full canopy" };
    if (day >= 244 && day < 335) return { name: "Autumn", desc: "ochre foliage" };
    return { name: "Winter", desc: "bare branches" };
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

  function drawPlateHeader(g, W, padX, titleRight, subtitleRight, isEn) {
    const SERIF = isEn ? SERIF_EN : SERIF_ZH;
    const SANS = isEn ? SANS_EN : SANS_ZH;
    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, 152);

    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillStyle = C.ink;
    if (isEn) {
      g.font = "700 46px " + SERIF;
      g.fillText("KAGENIWA", padX, 88);
      const kW = g.measureText("KAGENIWA").width;
      g.fillStyle = C.ink3;
      g.font = "italic 20px " + SERIF;
      g.fillText("The tree is outside. What we invite in is only its shadow.", padX + kW + 28, 86);
    } else {
      g.font = "900 54px " + SERIF;
      g.fillText("影庭", padX, 90);
      const kW = g.measureText("影庭").width;
      g.fillStyle = C.ink2;
      g.font = "600 22px " + SANS;
      g.fillText("K A G E N I W A", padX + kW + 24, 86);
      g.fillStyle = C.ink3;
      g.font = "500 20px " + SERIF;
      g.fillText("木は外にある。庭に招くのは、影だけ。", padX + kW + 258, 86);
    }

    g.textAlign = "right";
    g.fillStyle = C.ink;
    g.font = "700 24px " + SERIF;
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

  function drawPill(g, x, y, text, alignRight, isEn) {
    g.font = "600 18px " + (isEn ? SANS_EN : SANS_ZH);
    const tw = g.measureText(text).width;
    const pw = tw + 30, ph = 38;
    const bx = alignRight ? x - pw : x;
    g.fillStyle = "rgba(38,36,32,0.78)";
    g.beginPath();
    if (g.roundRect) g.roundRect(bx, y, pw, ph, 19);
    else g.rect(bx, y, pw, ph);
    g.fill();
    g.fillStyle = "#f4efe4";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(text, bx + 15, y + ph * 0.5 + 0.5);
  }

  /* ============ 1. 导出单帧方案册分析图 (2400 × 1620，支持 zh / en) ============ */
  function exportAnalysis(lang) {
    const isEn = lang === "en";
    const SERIF = isEn ? SERIF_EN : SERIF_ZH;
    const SANS = isEn ? SANS_EN : SANS_ZH;
    const S = K.state;
    render();

    const sun = sunPos(S.lat, S.day, S.time);
    const rs = sunriseSunset(S.lat, S.day);
    const density = canopyDensity(S.day);
    const season = isEn ? seasonEn(S.day) : seasonInfo(S.day);
    const bench = benchSun(sun.s, density);
    const patches = lightPatch(sun.s);
    const patchArea = patches.reduce((a, p) => a + p.area, 0);
    const patchNames = patches.filter(p => p.area > 0.03).map(p => (isEn ? p.surf.nameEn : p.surf.name));
    const winRaw = shadowWindow();
    const noSh = winRaw === "今日树影不入庭";
    const win = isEn ? (noSh ? "No entry (>1.2%)" : winRaw) : winRaw;
    const azDeg = (((sun.az % 360) + 360) % 360);
    const dateStr = isEn ? fmtDateEn(S.day) : fmtDate(S.day);
    const compStr = isEn ? compassEn(sun.az) : compass(sun.az);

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
      isEn ? "Solar & Shadow Analysis" : "太阳与树影分析图",
      (isEn ? "PROGRAMMATIC NON-AI SIMULATION  ·  " : "SOLAR & SHADOW ANALYSIS  ·  ") + cityLabel(S.lat, isEn),
      isEn
    );

    const mainX = padX, mainY = 172, mainW = 1620, mainH = 1090;
    const mainImg = snapshot(mainW, mainH, { labels: false, distScale: 1.04 });
    g.drawImage(mainImg, mainX, mainY, mainW, mainH);
    drawCornerMarks(g, mainX, mainY, mainW, mainH);

    drawPill(
      g, mainX + 24, mainY + mainH - 62,
      dateStr + " · " + fmtTime(S.time) + (isEn ? " TST" : " 真太阳时") + "  ·  α " + sun.alt.toFixed(1) + "°  ·  A " + azDeg.toFixed(0) + "° " + compStr,
      false, isEn
    );

    // 右侧卡片（重绘对应语言平面小图）
    drawPlan(sun, density, isEn ? "en" : "zh");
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
    drawPlan(sun, density, "zh"); // 恢复页面默认中文平面

    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = C.ink2;
    g.font = "500 17px " + SANS;
    g.fillText(
      isEn ? "Plan & solar azimuth (North up · 1.8 m dripline dashed)" : "平面与太阳方位（上北下南 · 虚线为 1.8 m 基准滴水线）",
      sideX + sideW / 2, planY + planSize + 30
    );

    const rows = isEn ? [
      ["Date / Time", dateStr + " · " + fmtTime(S.time) + " (TST)"],
      ["Latitude", cityLabel(S.lat, true)],
      ["Solar Altitude", sun.alt.toFixed(1) + "° (δ " + sun.decl.toFixed(1) + "°)"],
      ["Solar Azimuth", azDeg.toFixed(0) + "° " + compStr + " (CW from N)"],
      ["Bench Canopy Shade", sun.alt <= 0 ? "Night" : Math.round(bench.tree * 100) + "% (direct " + Math.round(bench.direct * 100) + "%)"],
      ["Direct Sun Patch", sun.alt <= 0 ? "—" : patchArea.toFixed(2) + " m²"],
      ["Sunrise / Sunset", rs.rise !== undefined ? fmtTime(rs.rise) + " – " + fmtTime(rs.set) + " (" + rs.len.toFixed(1) + " h)" : "—"],
      ["Canopy Density", season.name + " · " + Math.round(density * 100) + "% (" + season.desc + ")"],
      ["Tree / Setback", "H " + S.treeH.toFixed(1) + " m · R " + S.canopyR.toFixed(1) + " m · 1.84 m"],
      ["Skylight Offset", skyOffsetText(S.skyX, "偏西", "偏东", "W", "E", true) + " · " + skyOffsetText(S.skyY, "偏南", "偏北", "S", "N", true)],
      ["Shadow Window", win, true]
    ] : [
      ["日期 · 时刻", dateStr + "  " + fmtTime(S.time) + "（真太阳时）"],
      ["地点纬度", cityLabel(S.lat, false)],
      ["太阳高度角", sun.alt.toFixed(1) + "°（赤纬 " + sun.decl.toFixed(1) + "°）"],
      ["太阳方位角", azDeg.toFixed(0) + "° " + compStr + "（自正北顺时针）"],
      ["长椅树影覆盖", sun.alt <= 0 ? "夜间无直射" : Math.round(bench.tree * 100) + "%（直射 " + Math.round(bench.direct * 100) + "%）"],
      ["直射光斑面积", sun.alt <= 0 ? "—" : patchArea.toFixed(2) + " m²" + (patchNames.length ? "（" + patchNames.join("/") + "）" : "")],
      ["日出 / 日落", rs.rise !== undefined ? fmtTime(rs.rise) + " – " + fmtTime(rs.set) + "（" + rs.len.toFixed(1) + " h）" : "—"],
      ["季节与树冠", season.name + " · 疏密 " + Math.round(density * 100) + "%（" + season.desc + "）"],
      ["树高 / 冠径 / 退距", S.treeH.toFixed(1) + " m / " + S.canopyR.toFixed(1) + " m / 1.84 m"],
      ["天窗偏移", skyOffsetText(S.skyX, "偏西", "偏东", "W", "E", false) + " · " + skyOffsetText(S.skyY, "偏南", "偏北", "S", "N", false)],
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
      g.font = (highlight ? "700 20px " : "600 18.5px ") + SANS;
      g.fillText(v, sideX + sideW - 30, midY);
      ry += rowH;
    }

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
    g.font = "700 30px " + SERIF;
    g.fillText(
      dateStr + " · " + fmtTime(S.time) + "   |   " + cityLabel(S.lat, isEn) +
      (isEn ? "   |   Altitude " : "   |   太阳高度角 ") + sun.alt.toFixed(1) + "°" +
      (isEn ? "   |   Azimuth " : "   |   方位角 ") + azDeg.toFixed(0) + "° " + compStr,
      padX, footY + 62
    );

    g.fillStyle = C.ink2;
    g.font = "400 18px " + SANS;
    g.fillText(
      isEn
        ? "Unified geometry: 4×4 m clear court (4.4×4.4 m outer, 200 mm wall) · H 2.8 m (2.6 m clear + 200 mm roof slab) · 1200×1200 clear skylight (-0.4,-0.4) · Bench N wall (0..1.8, 1.52..1.97) · Tree (-3.5,-3.5)"
        : "统一基准：庭院内净 4×4 m（外皮 4.4 m，墙厚 200）· 总高 2.8 m（净高 2.6 + 屋面板 0.2 含深井遮挡）· 1200×1200 净透光天窗 (-0.4,-0.4) · 长椅北墙东段 · 树干 (-3.5,-3.5) 距外角 1.84 m",
      padX, footY + 114
    );

    g.fillStyle = C.ink3;
    g.font = "400 17px " + SANS;
    g.fillText(
      isEn
        ? "Model: δ = 23.44°·sin(360°(284+N)/365), H = 15°×(TST−12); 200 mm skylight-well & bench-occluded sun patches; bench shade via ellipsoid × density; window via discrete hits (peak >1.2%)."
        : "计算模型：δ = 23.44°·sin(360°(284+N)/365)，H = 15°×(真太阳时−12)；含 200 mm 深井与长椅遮挡扣减；长椅遮阴率用解析椭球×疏密，入庭窗口用离散枝叶点云（峰值 >1.2%）。",
      padX, footY + 158
    );
    g.textAlign = "right";
    g.fillStyle = C.green;
    g.font = "600 17.5px " + SANS;
    g.fillText(
      isEn ? "Programmatic HTML5 Canvas 2D · Non-AI Simulation" : "纯天文与几何模拟 · 非 AI 生成（可直接作为方案科学依据）",
      W - padX, footY + 158
    );

    const suffix = isEn ? "-en" : "";
    const fname = "kageniwa-analysis" + suffix + "-" + fmtDateEn(S.day).replace(" ", "") + "-" + fmtTime(S.time).replace(":", "") + "-lat" + S.lat.toFixed(1) + ".png";
    downloadCanvas(out, fname);
  }

  /* ============ 2. 导出四季对比图（2×2 四宫格，2400 × 1780，支持 zh / en） ============ */
  function exportFourSeasons(lang) {
    const isEn = lang === "en";
    const SERIF = isEn ? SERIF_EN : SERIF_ZH;
    const SANS = isEn ? SANS_EN : SANS_ZH;
    const S = K.state;
    const savedPlaying = S.playing;
    S.playing = null;

    const seasons = [
      { idx: "01", titleZh: "春分", titleEn: "Spring Equinox", en: "SPRING EQUINOX", day: 80 },
      { idx: "02", titleZh: "夏至", titleEn: "Summer Solstice", en: "SUMMER SOLSTICE", day: 172 },
      { idx: "03", titleZh: "秋分", titleEn: "Autumn Equinox", en: "AUTUMN EQUINOX", day: 266 },
      { idx: "04", titleZh: "冬至", titleEn: "Winter Solstice", en: "WINTER SOLSTICE", day: 355 }
    ];

    const W = 2400, H = 1780, padX = 88, gapX = 48, gapY = 42;
    const cellW = Math.round((W - padX * 2 - gapX) / 2);
    const imgH = 556;
    const capH = 110;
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
      isEn ? ("Four-Season Shadow Comparison (" + fmtTime(S.time) + " TST)") : ("四季光影对比分析（" + fmtTime(S.time) + " 真太阳时）"),
      (isEn ? "PROGRAMMATIC NON-AI SIMULATION  ·  " : "FOUR-SEASON COMPARISON  ·  ") + cityLabel(S.lat, isEn),
      isEn
    );

    let summerNoShadow = false;
    for (let i = 0; i < seasons.length; i++) {
      const se = seasons[i];
      const panelImg = snapshot(cellW, imgH, { day: se.day, labels: false, distScale: 1.12 });

      const prevDay = S.day;
      S.day = se.day;
      const sun = sunPos(S.lat, S.day, S.time);
      const dens = canopyDensity(S.day);
      const bench = benchSun(sun.s, dens);
      const winRaw = shadowWindow();
      S.day = prevDay;

      const azDeg = (((sun.az % 360) + 360) % 360);
      const noSh = winRaw === "今日树影不入庭";
      if (se.day === 172 && noSh) summerNoShadow = true;

      const col = i % 2;
      const row = (i / 2) | 0;
      const x = padX + col * (cellW + gapX);
      const y = startY + row * (cellH + gapY);

      g.fillStyle = C.panel;
      g.fillRect(x, y, cellW, cellH);
      g.drawImage(panelImg, x, y, cellW, imgH);

      const dStr = isEn ? fmtDateEn(se.day) : fmtDate(se.day);
      drawPill(g, x + cellW - 20, y + 18, se.idx + "  " + dStr + " · " + fmtTime(S.time) + (isEn ? " TST" : ""), true, isEn);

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
      g.fillText(se.idx + "  " + (isEn ? se.titleEn : se.titleZh) + " · " + dStr, x + 24, y + imgH + 44);

      g.fillStyle = C.ink3;
      g.font = "500 16px " + SANS;
      g.fillText(isEn ? ("Canopy density " + Math.round(dens * 100) + "%") : se.en, x + 24, y + imgH + 80);

      g.textAlign = "right";
      g.fillStyle = C.ink;
      g.font = "600 22px " + SANS;
      if (isEn) {
        g.fillText(
          "α " + sun.alt.toFixed(1) + "°   ·   A " + azDeg.toFixed(0) + "° " + compassEn(sun.az),
          x + cellW - 24, y + imgH + 42
        );
      } else {
        g.fillText(
          "α " + sun.alt.toFixed(1) + "°   ·   A " + azDeg.toFixed(0) + "° " + compass(sun.az) + "   ·   疏密 " + Math.round(dens * 100) + "%",
          x + cellW - 24, y + imgH + 42
        );
      }

      g.fillStyle = noSh ? C.accent : C.ink2;
      g.font = (noSh ? "700 20px " : "500 19.5px ") + SANS;
      if (isEn) {
        const winTxt = noSh ? "0.0% entry all day (roof self-shades)" : ("Shadow window: " + winRaw);
        g.fillText(winTxt, x + cellW - 24, y + imgH + 80);
      } else {
        const winLabel = noSh ? "全天树影不入庭（盛夏自成阴凉）" : "今日入庭：" + winRaw;
        g.fillText(
          "长椅树影 " + Math.round(bench.tree * 100) + "%   ·   " + winLabel,
          x + cellW - 24, y + imgH + 80
        );
      }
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
    g.font = "700 23px " + SERIF;
    const conclusion = isEn
      ? (summerNoShadow
          ? "Verified result: High summer sun casts 0.0% SW canopy shadow on Jun 21 (roof self-shades); canopy shadow enters across autumn, winter & spring afternoons."
          : "Fixed viewpoint & time (" + fmtTime(S.time) + " TST) comparing real seasonal solar angles and canopy density in the 4×4 m court.")
      : (summerNoShadow
          ? "验证结论：盛夏太阳偏高偏西北，西南墙外落叶树影全天不入庭（庭院自成阴凉）；春分、秋分、冬至午后树影如约登场。"
          : "固定视角与时刻（" + fmtTime(S.time) + " 真太阳时），对比同一 4×4 m 空间原型在四季日照角与树冠疏密下的真实光影演替。");
    g.fillText(conclusion, padX, footY + 56);

    g.fillStyle = C.ink2;
    g.font = "400 18px " + SANS;
    g.fillText(
      isEn
        ? ("Unified model: 4×4 m clear · H 2.8 m (2.6 clear + 0.2 slab well) · 1200×1200 clear skylight (-0.4,-0.4) · Tree (-3.5,-3.5) H " + S.treeH.toFixed(1) + " m R " + S.canopyR.toFixed(1) + " m (1.84 m conceptual setback) · " + cityLabel(S.lat, true))
        : ("统一基准：庭院 4×4 m · 总高 2.8 m（含 200 mm 天窗深井）· 1200×1200 净透光天窗 (-0.4,-0.4) · 树干 (-3.5,-3.5) 概念退距 1.84 m · 树高 " + S.treeH.toFixed(1) + " m · 冠径 " + S.canopyR.toFixed(1) + " m · " + cityLabel(S.lat, false)),
      padX, footY + 100
    );

    g.textAlign = "right";
    g.fillStyle = C.green;
    g.font = "600 18px " + SANS;
    g.fillText(isEn ? "Programmatic HTML5 Canvas 2D · Non-AI" : "纯天文与几何模拟 · 非 AI 生成", W - padX, footY + 100);

    const suffix = isEn ? "-en" : "";
    const fname = "kageniwa-4seasons" + suffix + "-" + fmtTime(S.time).replace(":", "") + "-lat" + S.lat.toFixed(1) + ".png";
    downloadCanvas(out, fname);
  }

  K.exporter = { exportAnalysis, exportFourSeasons };
})(window);

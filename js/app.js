(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const S = K.state;
  const { clamp, fmtDate, fmtTime, compass } = K.util;
  const { sunriseSunset } = K.solar;
  const { seasonInfo } = K.tree;
  const { benchSun, shadowWindow } = K.geometry;
  const { canvas: cv, render, resize } = K.renderer;

  const $ = id => document.getElementById(id);

  /* ============ 读数更新 ============ */
  function updateReadouts(sun, patches, tally, shadowCount, density) {
    const season = seasonInfo(S.day);
    $("ovDate").textContent = fmtDate(S.day);
    $("ovTime").textContent = fmtTime(S.time);
    $("ovSeason").textContent = season.name + " · " + season.desc + " · 北纬 " + S.lat.toFixed(1) + "°";
    $("dateVal").textContent = fmtDate(S.day);
    $("timeVal").textContent = fmtTime(S.time);

    const rs = sunriseSunset(S.lat, S.day);
    $("stAlt").innerHTML = sun.alt.toFixed(1) + "°";
    $("stAltS").textContent = sun.alt <= 0
      ? "太阳在地平线以下"
      : "赤纬 " + sun.decl.toFixed(1) + "° · " + (sun.alt < 12 ? "低角度斜射" : sun.alt > 55 ? "近乎直射" : "斜射入庭");
    $("stAz").innerHTML = (((sun.az % 360) + 360) % 360).toFixed(0) + "° <small>" + compass(sun.az) + "</small>";

    const bench = benchSun(sun.s, density);
    $("stBench").innerHTML = Math.round(bench.tree * 100) + "%";
    $("stBenchS").textContent = sun.alt <= 0
      ? "夜间无直射"
      : "直射 " + Math.round(bench.direct * 100) + "% · 其余在屋顶阴影里";

    const patchArea = patches.reduce((a, p) => a + p.area, 0);
    const patchNames = patches.filter(p => p.area > 0.03).map(p => p.surf.name);
    $("stPatch").innerHTML = sun.alt <= 0 ? "—" : patchArea.toFixed(1) + " <small>m²</small>";
    $("stPatchS").textContent = sun.alt <= 0
      ? "天窗无直射光进入"
      : patchNames.length ? "落在" + patchNames.join("、") : "光斑未落入庭内";

    const where = [];
    const nameOf = { floor: "地面", north: "北墙", east: "东墙", bench: "长椅", west: "西墙", south: "南墙" };
    for (const id of ["bench", "north", "east", "floor", "west", "south"]) {
      if ((tally[id] || 0) > 6) where.push(nameOf[id]);
    }
    const win = shadowWindow();
    let status;
    if (sun.alt <= -1) status = "夜间——庭里只剩天窗框住的一小块天。";
    else if (sun.alt <= 0) status = "太阳将" + (S.time < 12 ? "升" : "落") + "，天光漫入，尚无直射。";
    else if (shadowCount > 14 && where.length) {
      status = "树影正落在<b>" + where.slice(0, 3).join("、") + "</b>上，随时间缓缓移动。";
    } else if (win === "今日树影不入庭") {
      status = patchNames.length
        ? "盛夏庭院自成阴凉——今日西南树影不入庭，直射光斑在<b>" + patchNames.slice(0, 3).join("、") + "</b>。"
        : "盛夏庭院自成阴凉——阳光被屋顶遮挡，庭内只有漫射天光。";
    } else if (patchNames.length) {
      status = "直射光斑在" + patchNames.slice(0, 3).join("、") + "，<b>树影未入庭</b>——" +
        (S.time < 12 ? "西南的树要等午后才轮到它。" : S.time > 16.5 ? "今日的树影时段已经过去了。" : "稍候午后斜阳，或微调树冠与天窗位置。");
    } else {
      status = "阳光被屋顶挡住，庭内只有漫射天光。";
    }
    $("ovStatus").innerHTML = status;

    $("planInfo").innerHTML =
      "日出 <b>" + (rs.rise !== undefined ? fmtTime(rs.rise) : "—") + "</b> · 日落 <b>" + (rs.set !== undefined ? fmtTime(rs.set) : "—") + "</b><br>" +
      "昼长 <b>" + (rs.len !== undefined ? rs.len.toFixed(1) + " 小时" : "—") + "</b><br>" +
      "树冠疏密 <b>" + Math.round(density * 100) + "%</b>（" + season.desc + "）<br>" +
      '今日树影入庭<br><span class="win">' + win + "</span>";
  }

  K.onAfterRender = ({ sun, patches, tally, shadowCount, density }) => {
    updateReadouts(sun, patches, tally, shadowCount, density);
  };

  /* ============ 控件同步与事件绑定 ============ */
  function paintRange(el) {
    const p = ((el.value - el.min) / (el.max - el.min)) * 100;
    el.style.setProperty("--p", p + "%");
  }

  const ranges = {
    date: $("dateRange"),
    time: $("timeRange"),
    lat: $("latRange"),
    treeH: $("treeH"),
    canopyR: $("canopyR"),
    skyX: $("skyX"),
    skyY: $("skyY")
  };

  function syncControls() {
    ranges.date.value = Math.round(S.day);
    ranges.time.value = S.time;
    ranges.lat.value = S.lat;
    ranges.treeH.value = S.treeH;
    ranges.canopyR.value = S.canopyR;
    ranges.skyX.value = S.skyX;
    ranges.skyY.value = S.skyY;
    Object.values(ranges).forEach(paintRange);

    $("latVal").textContent = S.lat.toFixed(1) + "°";
    $("treeHVal").textContent = S.treeH.toFixed(1) + " m";
    $("canopyRVal").textContent = S.canopyR.toFixed(1) + " m";
    $("skyXVal").textContent = Math.abs(S.skyX) < 0.05 ? "居中" : (S.skyX < 0 ? "偏西 " : "偏东 ") + Math.abs(S.skyX).toFixed(1) + " m";
    $("skyYVal").textContent = Math.abs(S.skyY) < 0.05 ? "居中" : (S.skyY < 0 ? "偏南 " : "偏北 ") + Math.abs(S.skyY).toFixed(1) + " m";

    document.querySelectorAll("#latChips .chip").forEach(ch =>
      ch.classList.toggle("on", Math.abs(parseFloat(ch.dataset.lat) - S.lat) < 0.05)
    );
    document.querySelectorAll("#seasonChips .chip").forEach(ch =>
      ch.classList.toggle("on", Math.abs(parseInt(ch.dataset.day, 10) - S.day) < 2)
    );
  }

  function stopPlay() {
    S.playing = null;
    $("playDay").textContent = "▶ 播放一天";
    $("playDay").classList.remove("playing");
    $("playYear").textContent = "▶ 播放一年";
    $("playYear").classList.remove("playing");
  }

  ranges.date.addEventListener("input", e => { stopPlay(); S.day = +e.target.value; syncControls(); render(); });
  ranges.time.addEventListener("input", e => { stopPlay(); S.time = +e.target.value; syncControls(); render(); });
  ranges.lat.addEventListener("input", e => { S.lat = +e.target.value; syncControls(); render(); });
  ranges.treeH.addEventListener("input", e => { S.treeH = +e.target.value; syncControls(); render(); });
  ranges.canopyR.addEventListener("input", e => { S.canopyR = +e.target.value; syncControls(); render(); });
  ranges.skyX.addEventListener("input", e => { S.skyX = +e.target.value; syncControls(); render(); });
  ranges.skyY.addEventListener("input", e => { S.skyY = +e.target.value; syncControls(); render(); });

  document.querySelectorAll("#latChips .chip").forEach(ch =>
    ch.addEventListener("click", () => { S.lat = parseFloat(ch.dataset.lat); syncControls(); render(); })
  );
  document.querySelectorAll("#seasonChips .chip").forEach(ch =>
    ch.addEventListener("click", () => { stopPlay(); S.day = parseInt(ch.dataset.day, 10); syncControls(); render(); })
  );

  $("togRays").addEventListener("change", e => { S.rays = e.target.checked; render(); });
  $("togLabels").addEventListener("change", e => { S.labels = e.target.checked; render(); });
  $("togFigure").addEventListener("change", e => { S.figure = e.target.checked; render(); });

  /* ============ 播放 ============ */
  let lastT = 0;
  function tick(ts) {
    if (!S.playing) return;
    const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);
    lastT = ts;
    if (S.playing === "day") {
      S.time = (S.time + dt * 1.7) % 24;
    } else {
      S.day += dt * 20;
      if (S.day > 365) S.day -= 365;
    }
    syncControls();
    render();
    requestAnimationFrame(tick);
  }

  function togglePlay(mode, btn) {
    if (S.playing === mode) { stopPlay(); return; }
    stopPlay();
    S.playing = mode;
    btn.textContent = "⏸ 暂停";
    btn.classList.add("playing");
    lastT = performance.now();
    requestAnimationFrame(tick);
  }

  $("playDay").addEventListener("click", e => togglePlay("day", e.currentTarget));
  $("playYear").addEventListener("click", e => togglePlay("year", e.currentTarget));

  /* ============ 视角拖动 / 缩放 ============ */
  let drag = null;
  cv.addEventListener("pointerdown", e => {
    drag = { x: e.clientX, y: e.clientY };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY };
    S.yaw = clamp(S.yaw + dx * 0.005, -0.85, 0.85);
    S.pitch = clamp(S.pitch + dy * 0.004, 0.14, 1.05);
    render();
  });
  cv.addEventListener("pointerup", () => { drag = null; });
  cv.addEventListener("pointercancel", () => { drag = null; });
  cv.addEventListener("wheel", e => {
    e.preventDefault();
    S.dist = clamp(S.dist * (e.deltaY > 0 ? 1.08 : 0.93), 7.5, 19);
    render();
  }, { passive: false });

  $("zoomIn").addEventListener("click", () => { S.dist = clamp(S.dist * 0.88, 7.5, 20); render(); });
  $("zoomOut").addEventListener("click", () => { S.dist = clamp(S.dist * 1.14, 7.5, 20); render(); });
  $("resetView").addEventListener("click", () => { S.yaw = -0.05; S.pitch = 0.30; S.dist = 14.4; render(); });

  /* ============ 保存 / 导出分析图 PNG ============ */
  $("exportAnalysis").addEventListener("click", () => K.exporter.exportAnalysis("zh"));
  $("exportSeasons").addEventListener("click", () => K.exporter.exportFourSeasons("zh"));
  if ($("exportAnalysisEn")) $("exportAnalysisEn").addEventListener("click", () => K.exporter.exportAnalysis("en"));
  if ($("exportSeasonsEn")) $("exportSeasonsEn").addEventListener("click", () => K.exporter.exportFourSeasons("en"));
  $("savePng").addEventListener("click", () => {
    render();
    cv.toBlob(blob => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "kageniwa-" + fmtDate(S.day) + "-" + fmtTime(S.time).replace(":", "") + "-lat" + S.lat.toFixed(1) + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, "image/png");
  });

  new ResizeObserver(resize).observe($("stage"));
  syncControls();
  resize();
})(window);

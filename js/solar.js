(function (root) {
  "use strict";
  const K = root.Kageniwa;
  const { D2R, R2D } = K.const;
  const { clamp } = K.util;

  /* ============ 太阳位置（真实天文公式） ============ */
  function sunPos(latDeg, day, timeH) {
    const decl = 23.44 * Math.sin((360 * (284 + day)) / 365 * D2R) * D2R;   // 赤纬
    const phi = latDeg * D2R;
    const H = 15 * (timeH - 12) * D2R;                                      // 时角
    const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
    const alt = Math.asin(clamp(sinAlt, -1, 1));
    const cosAz = (Math.sin(decl) - sinAlt * Math.sin(phi)) / (Math.cos(alt) * Math.cos(phi) || 1e-9);
    let az = Math.acos(clamp(cosAz, -1, 1));
    if (H > 0) az = 2 * Math.PI - az;                                       // 下午转到西侧
    const s = {                                                             // 指向太阳的单位向量：x东 y北 z上
      x: Math.cos(alt) * Math.sin(az),
      y: Math.cos(alt) * Math.cos(az),
      z: Math.sin(alt)
    };
    return { alt: alt * R2D, az: az * R2D, decl: decl * R2D, s };
  }

  function sunriseSunset(latDeg, day) {
    const decl = 23.44 * Math.sin((360 * (284 + day)) / 365 * D2R) * D2R;
    const c = -Math.tan(latDeg * D2R) * Math.tan(decl);
    if (c < -1) return { polar: "day" };
    if (c > 1) return { polar: "night" };
    const h0 = (Math.acos(c) * R2D) / 15;
    return { rise: 12 - h0, set: 12 + h0, len: 2 * h0 };
  }

  K.solar = { sunPos, sunriseSunset };
})(window);

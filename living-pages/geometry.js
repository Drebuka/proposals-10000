export function through(h, x, y) {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}
export function quadThrough(h, x, y, w, hh) {
  return [
    ...through(h, x, y),
    ...through(h, x + w, y),
    ...through(h, x + w, y + hh),
    ...through(h, x, y + hh),
  ];
}
export function after(a, b) {
  const m = new Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      m[r * 3 + c] =
        a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return m.map((n) => n / m[8]);
}
export function inverse(h) {
  const [a, b, c, d, e, f, g, i, j] = Array.from(h);
  const m = [
    e * j - f * i,
    c * i - b * j,
    b * f - c * e,
    f * g - d * j,
    a * j - c * g,
    c * d - a * f,
    d * i - e * g,
    b * g - a * i,
    a * e - b * d,
  ];
  return m.map((n) => n / m[8]);
}
export function coverCrop(pictureW, pictureH, viewW, viewH) {
  const scale = Math.max(viewW / pictureW, viewH / pictureH);
  const w = viewW / scale;
  const h = viewH / scale;
  return { x: (pictureW - w) / 2, y: (pictureH - h) / 2, w, h, scale };
}
export function readingSize(viewW, viewH, short = 400) {
  const k = short / Math.min(viewW, viewH);
  const width = Math.max(4, Math.round((viewW * k) / 4) * 4);
  return { width, height: Math.round((viewH * width) / viewW) };
}
export function plausible(h, pw, ph, fw, fh) {
  for (let i = 0; i < 9; i++) if (!Number.isFinite(h[i])) return false;
  for (const [x, y] of [
    [0, 0],
    [pw, 0],
    [pw, ph],
    [0, ph],
  ])
    if ((h[6] * x + h[7] * y + h[8]) * h[8] <= 0) return false;
  const q = quadThrough(h, 0, 0, pw, ph);
  const side = [];
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2, 3, 4, 5].map(
      (k) => q[(i * 2 + k) % 8],
    );
    if ((bx - ax) * (cy - by) - (by - ay) * (cx - bx) <= 0) return false;
    area += (ax * by - bx * ay) / 2;
    side.push(Math.hypot(bx - ax, by - ay));
  }
  if (area < fw * fh * 0.02 || area > fw * fh * 12) return false;
  const lop = (a, b) => Math.min(a, b) / Math.max(a, b) < 1 / 4;
  return !lop(side[0], side[2]) && !lop(side[1], side[3]);
}
export function travel(a, b, pw, ph, fw, fh) {
  let far = 0;
  for (let i = 0; i <= 6; i++)
    for (let k = 0; k <= 6; k++) {
      const [x, y] = through(b, (pw * i) / 6, (ph * k) / 6);
      if (x < 0 || y < 0 || x > fw || y > fh) continue;
      const [u, v] = through(a, (pw * i) / 6, (ph * k) / 6);
      far = Math.max(far, Math.hypot(x - u, y - v));
    }
  return far;
}
export function settle(shown, measured, moved, rest = 0.45, least = 0.25) {
  if (!shown || moved >= rest) return measured;
  const k = least + (1 - least) * (moved / rest) ** 2;
  return measured.map((m, i) => shown[i] + k * (m - shown[i]));
}

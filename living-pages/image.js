export function halve(p) {
  const width = p.width >> 1;
  const height = p.height >> 1;
  const data = new Uint8Array(width * height);
  const s = p.data;
  for (let y = 0; y < height; y++) {
    let a = y * 2 * p.width;
    let b = a + p.width;
    let o = y * width;
    for (let x = 0; x < width; x++, a += 2, b += 2)
      data[o++] = (s[a] + s[a + 1] + s[b] + s[b + 1] + 2) >> 2;
  }
  return { data, width, height };
}
export function ladder(p, least = 24, most = 6) {
  const out = [p];
  while (out.length < most && Math.min(p.width, p.height) >> 1 >= least)
    out.push((p = halve(p)));
  return out;
}
export function soften(p) {
  const { width: w, height: h, data: s } = p;
  const mid = new Uint16Array(w * h);
  const data = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      mid[i] = s[i - (x ? 1 : 0)] + 2 * s[i] + s[i + (x < w - 1 ? 1 : 0)];
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      data[i] =
        (mid[i - (y ? w : 0)] +
          2 * mid[i] +
          mid[i + (y < h - 1 ? w : 0)] +
          8) >>
        4;
  return { data, width: w, height: h };
}

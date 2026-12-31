import { after, inverse, plausible, settle, travel } from "./geometry.js";
import { ladder, soften } from "./image.js";
const SIDE = 8;
const N = SIDE * SIDE;
const CELL = 9;
const KEEP = [220, 130, 70, 40, 20];
const ROUNDS = [10, 6, 6, 8, 8];
const DONE = [0.012, 0.08, 0.15, 0.3, 0.5];
const NOISE = 3.5;
const LIKE = 0.6;
const FOLLOW = 0.42;
const FIND = 0.65;
const SURE = 0.55;
const PART = 0.25;
const LEAST = 9;
const GIVE = [1e3, 1, 1, 1e3, 1, 1, 0.15, 0.15];
const ROAM = [1e3, 60, 60, 1e3, 60, 60, 60, 60];
export class PageTracker {
  constructor(page) {
    this.levels = [];
    this.h = null;
    this.shown = null;
    this.step1 = null;
    this.misses = 0;
    this.across = 0;
    this.I = new Float32Array(N);
    this.width = page.width;
    this.height = page.height;
    const sizes = ladder(soften(page), 28, KEEP.length);
    this.levels = sizes.map((p, i) => cut(p, 2 ** i, KEEP[i]));
    this.search = new Search(sizes);
  }
  get points() {
    return this.levels[0].count;
  }
  reset() {
    this.h = this.shown = this.step1 = null;
    this.misses = 0;
  }
  step(frame) {
    if (this.across && this.across !== frame.width) {
      const k = frame.width / this.across;
      const to = (h) => h && after([k, 0, 0, 0, k, 0, 0, 0, 1], h);
      this.h = to(this.h);
      this.shown = to(this.shown);
      this.step1 = null;
    }
    this.across = frame.width;
    const f = ladder(soften(frame));
    if (this.h) {
      const fit = this.follow(f);
      if (fit) return this.take(fit, frame, "followed");
      this.step1 = null;
      if (++this.misses < 3) return null;
    }
    const found = this.find(f);
    if (!found) {
      if (this.misses > 12) this.reset();
      return null;
    }
    this.reset();
    return this.take(found, frame, "found");
  }
  take(fit, frame, from) {
    this.step1 = this.h ? after(fit.h, inverse(this.h)) : null;
    this.h = fit.h;
    this.misses = 0;
    const moved = this.shown
      ? travel(
          this.shown,
          fit.h,
          this.width,
          this.height,
          frame.width,
          frame.height,
        )
      : Infinity;
    this.shown = settle(this.shown, fit.h, moved);
    return { h: this.shown, like: fit.like, from };
  }
  follow(f) {
    const was = this.h;
    const starts = [was];
    if (this.step1) starts.unshift(after(this.step1, was));
    let start = starts[0];
    let best = -1;
    const coarse = this.levels.length - 1;
    const like = (h) => this.read(f, h, Math.min(3, coarse), null).like;
    for (const s of starts) {
      const l = like(s);
      if (l > best) [best, start] = [l, s];
    }
    if (best < 0.55) {
      const reach = 0.09 * Math.min(f[0].width, f[0].height);
      const from = start;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          if (!dx && !dy) continue;
          const s = after([1, 0, dx * reach, 0, 1, dy * reach, 0, 0, 1], from);
          const l = like(s);
          if (l > best + 0.05) [best, start] = [l, s];
        }
    }
    const fit = this.fit(f, start, Math.min(3, coarse), GIVE);
    return fit && fit.share >= FOLLOW ? fit : null;
  }
  find(f) {
    let best = null;
    for (const h of this.search.look(f)) {
      const fit = this.fit(f, h, this.levels.length - 1, ROAM);
      if (
        !fit ||
        fit.share < FIND ||
        fit.like < SURE ||
        fit.part < PART ||
        (best && fit.share <= best.share)
      )
        continue;
      best = fit;
      if (fit.share > 0.85) break;
    }
    return best;
  }
  fit(f, start, from, give) {
    let h = start;
    const size = this.sizeAt(h);
    if (!size) return null;
    const to = Math.min(from, Math.max(0, Math.ceil(Math.log2(0.6 / size))));
    const gone = new Float64Array(8);
    for (let level = from; level >= to; level--) {
      let last = null;
      for (let r = 0; r < ROUNDS[level]; r++) {
        const s = this.read(f, h, level, gone, give);
        if (!s.fix) return null;
        if (last) {
          const share = dot(s.fix, last) / Math.max(1e-9, dot(last, last));
          if (share > 0.15 && share < 0.65)
            s.fix = s.fix.map((n) => n / (1 - share));
          last = null;
        } else last = s.fix;
        h = after(h, this.correction(s.fix));
        for (let i = 0; i < 8; i++) gone[i] += s.fix[i];
        if (!plausible(h, this.width, this.height, f[0].width, f[0].height))
          return null;
        if (
          Math.max(...s.fix.map(Math.abs)) * size < DONE[level] &&
          (level || r)
        )
          break;
      }
    }
    const { like, seen, inView } = this.read(f, h, to, null);
    if (inView < LEAST || seen < LEAST) return null;
    return {
      h,
      like,
      share: seen / inView,
      part: inView / this.levels[to].count,
    };
  }
  sizeAt(h) {
    const c = [this.width / 2, this.height / 2];
    const w = h[6] * c[0] + h[7] * c[1] + h[8];
    const det =
      h[0] * (h[4] * h[8] - h[5] * h[7]) -
      h[1] * (h[3] * h[8] - h[5] * h[6]) +
      h[2] * (h[3] * h[7] - h[4] * h[6]);
    const s = Math.sqrt(Math.abs(det / w ** 3));
    return Number.isFinite(s) ? s : 0;
  }
  correction(e) {
    const s = this.width / 2;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const k = e.map((n) => n / s);
    const c = [1 + k[1], k[2], k[0], k[4], 1 + k[5], k[3], k[6], k[7], 1];
    const into = [1 / s, 0, -cx / s, 0, 1 / s, -cy / s, 0, 0, 1];
    const back = [s, 0, cx, 0, s, cy, 0, 0, 1];
    return inverse(after(back, after(c, into)));
  }
  read(f, h, level, gone, give = GIVE) {
    const p = this.levels[level];
    const I = this.I;
    const A = gone ? new Float64Array(64) : null;
    const b = gone ? new Float64Array(8) : null;
    const J = new Float64Array(16);
    const half = this.width / 2;
    const cx = this.width / 2;
    const cy = this.height / 2;
    let inView = 0;
    let seen = 0;
    let sum = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.at[i * 2];
      const y = p.at[i * 2 + 1];
      const w = h[6] * x + h[7] * y + h[8];
      if (w <= 0) continue;
      const fx = (h[0] * x + h[1] * y + h[2]) / w;
      const fy = (h[3] * x + h[4] * y + h[5]) / w;
      const ax = ((h[0] - fx * h[6]) / w) * p.scale;
      const ay = ((h[3] - fy * h[6]) / w) * p.scale;
      const bx = ((h[1] - fx * h[7]) / w) * p.scale;
      const by = ((h[4] - fy * h[7]) / w) * p.scale;
      const step = Math.sqrt(Math.abs(ax * by - ay * bx));
      const m = Math.max(
        0,
        Math.min(f.length - 1, Math.round(Math.log2(step))),
      );
      const g = f[m];
      const k = 1 / (1 << m);
      const [ux, uy, vx, vy] = [ax * k, ay * k, bx * k, by * k];
      const c = (SIDE - 1) / 2;
      const ox = (fx + 0.5) * k - 0.5 - c * (ux + vx);
      const oy = (fy + 0.5) * k - 0.5 - c * (uy + vy);
      const e = SIDE - 1;
      const loX = ox + Math.min(0, e * ux) + Math.min(0, e * vx);
      const hiX = ox + Math.max(0, e * ux) + Math.max(0, e * vx);
      const loY = oy + Math.min(0, e * uy) + Math.min(0, e * vy);
      const hiY = oy + Math.max(0, e * uy) + Math.max(0, e * vy);
      const inside = Math.min(loX, loY, g.width - 1 - hiX, g.height - 1 - hiY);
      if (!(inside > 0)) continue;
      inView++;
      const d = g.data;
      const gw = g.width;
      let mean = 0;
      let sq = 0;
      for (let r = 0, n = 0; r < SIDE; r++) {
        let sx = ox + r * vx;
        let sy = oy + r * vy;
        for (let q = 0; q < SIDE; q++, n++, sx += ux, sy += uy) {
          const xi = sx | 0;
          const yi = sy | 0;
          const tx = sx - xi;
          const o = yi * gw + xi;
          const top = d[o] + tx * (d[o + 1] - d[o]);
          const low = d[o + gw] + tx * (d[o + gw + 1] - d[o + gw]);
          const v = top + (sy - yi) * (low - top);
          I[n] = v;
          mean += v;
          sq += v * v;
        }
      }
      mean /= N;
      const spread = Math.sqrt(Math.max(0, sq / N - mean * mean));
      if (spread < 1) continue;
      const base = i * N;
      let same = 0;
      let rx = 0;
      let ry = 0;
      for (let n = 0; n < N; n++) {
        const v = (I[n] - mean) / spread;
        const t = p.tone[base + n];
        same += v * t;
        rx += p.gx[base + n] * (v - t);
        ry += p.gy[base + n] * (v - t);
      }
      same /= N;
      sum += Math.max(0, same);
      if (same > LIKE) seen++;
      if (!A || !b) continue;
      const trust = Math.max(0, Math.min(1, (same - 0.3) / 0.5));
      if (!trust) continue;
      const weight =
        (trust * trust * Math.min(1, inside / 6)) /
        (0.1 + (NOISE / spread) ** 2);
      const u = (x - cx) / half;
      const v = (y - cy) / half;
      J.set([
        1,
        u,
        v,
        0,
        0,
        0,
        -u * u,
        -u * v,
        0,
        0,
        0,
        1,
        u,
        v,
        -u * v,
        -v * v,
      ]);
      const [xx, xy, yy] = [
        p.info[i * 3] * weight,
        p.info[i * 3 + 1] * weight,
        p.info[i * 3 + 2] * weight,
      ];
      for (let r = 0; r < 8; r++) {
        const jx = J[r] * xx + J[8 + r] * xy;
        const jy = J[r] * xy + J[8 + r] * yy;
        b[r] += (J[r] * rx + J[8 + r] * ry) * weight;
        for (let s = r; s < 8; s++) A[r * 8 + s] += jx * J[s] + jy * J[8 + s];
      }
    }
    let fix = null;
    if (A && b && gone && inView) {
      for (let r = 0; r < 8; r++) {
        const hold = 1 / give[r] ** 2;
        A[r * 9] += hold;
        b[r] -= hold * gone[r];
      }
      fix = solve(A, b);
    }
    return { fix, inView, seen, like: inView ? sum / inView : 0 };
  }
}
function cut(p, scale, keep) {
  const { width: w, height: h, data: d } = p;
  const edge = SIDE / 2 + 1;
  const all = [];
  const cols = Math.ceil(w / CELL);
  for (let y = edge; y < h - edge; y++)
    for (let x = edge; x < w - edge; x++) {
      let [xx, xy, yy] = [0, 0, 0];
      for (let j = -3; j <= 3; j += 2)
        for (let i = -3; i <= 3; i += 2) {
          const o = (y + j) * w + x + i;
          const gx = d[o + 1] - d[o - 1];
          const gy = d[o + w] - d[o - w];
          xx += gx * gx;
          xy += gx * gy;
          yy += gy * gy;
        }
      const mid = (xx + yy) / 2;
      const gap = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
      const r = Math.sqrt(Math.max(0, mid - gap)) + 0.25 * Math.sqrt(mid + gap);
      if (r > 14)
        all.push({ x, y, r, cell: ((y / CELL) | 0) * cols + ((x / CELL) | 0) });
    }
  const best = new Map();
  for (const s of all)
    if (s.r > (best.get(s.cell)?.r ?? 0)) best.set(s.cell, s);
  const spots = [...best.values()].sort((a, b) => b.r - a.r).slice(0, keep);
  const count = spots.length;
  const out = {
    scale,
    count,
    at: new Float32Array(count * 2),
    tone: new Float32Array(count * N),
    gx: new Float32Array(count * N),
    gy: new Float32Array(count * N),
    info: new Float32Array(count * 3),
  };
  spots.forEach((s, i) => {
    out.at[i * 2] = (s.x + 0.5) * scale - 0.5 + scale / 2;
    out.at[i * 2 + 1] = (s.y + 0.5) * scale - 0.5 + scale / 2;
    const from = -(SIDE / 2) + 1;
    let mean = 0;
    let sq = 0;
    for (let j = 0, n = 0; j < SIDE; j++)
      for (let k = 0; k < SIDE; k++, n++) {
        const v = d[(s.y + from + j) * w + s.x + from + k];
        out.tone[i * N + n] = v;
        mean += v / N;
        sq += (v * v) / N;
      }
    const spread = Math.sqrt(Math.max(1, sq - mean * mean));
    for (let j = 0, n = 0; j < SIDE; j++)
      for (let k = 0; k < SIDE; k++, n++) {
        const o = (s.y + from + j) * w + s.x + from + k;
        const at = i * N + n;
        out.tone[at] = (out.tone[at] - mean) / spread;
        out.gx[at] = (d[o + 1] - d[o - 1]) / (2 * scale * spread);
        out.gy[at] = (d[o + w] - d[o - w]) / (2 * scale * spread);
        out.info[i * 3] += out.gx[at] ** 2;
        out.info[i * 3 + 1] += out.gx[at] * out.gy[at];
        out.info[i * 3 + 2] += out.gy[at] ** 2;
      }
  });
  return out;
}
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
function solve(A, b) {
  const n = 8;
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < i; k++) s -= A[k * n + i] * A[k * n + j];
      if (i === j) {
        if (!(s > 1e-12)) return null;
        A[i * n + i] = Math.sqrt(s);
      } else A[i * n + j] = s / A[i * n + i];
    }
  }
  const x = Array.from(b);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) x[i] -= A[k * n + i] * x[k];
    x[i] /= A[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) x[i] -= A[i * n + k] * x[k];
    x[i] /= A[i * n + i];
  }
  return x;
}
const POINTS = 96;
const FIRST = 32;
const TURNS = 30;
const SIZES = [0.3, 0.37, 0.46, 0.57, 0.7, 0.87, 1.08, 1.34, 1.66];
const TRIES = 10;
class Search {
  constructor(page) {
    this.page = page;
    const { width: w, height: h } = page[0];
    this.spots = new Float32Array(POINTS * 2);
    for (let i = 0; i < POINTS; i++) {
      this.spots[i * 2] =
        (((0.5 + i * 0.7548776662466927) % 1) * 0.94 + 0.03 - 0.5) * w;
      this.spots[i * 2 + 1] =
        (((0.5 + i * 0.5698402909980532) % 1) * 0.94 + 0.03 - 0.5) * h;
    }
    this.tones = page.map((p, i) => {
      const k = 1 / 2 ** i;
      return Float32Array.from({ length: POINTS }, (_, n) => {
        const x = Math.min(
          p.width - 1,
          Math.max(0, Math.floor((this.spots[n * 2] + w / 2) * k)),
        );
        const y = Math.min(
          p.height - 1,
          Math.max(0, Math.floor((this.spots[n * 2 + 1] + h / 2) * k)),
        );
        return p.data[y * p.width + x];
      });
    });
  }
  look(f) {
    const m = Math.min(3, f.length - 1);
    const g = f[m];
    const cell = 1 << m;
    const { width: w, height: h, data } = g;
    const { width: pw, height: ph } = this.page[0];
    const short = Math.min(f[0].width, f[0].height);
    const off = new Int16Array(POINTS * 2);
    const best = [];
    let bar = 0.45;
    const mx = Math.round(w * 0.25);
    const my = Math.round(h * 0.25);
    for (const s of SIZES) {
      const size = (s * short) / pw;
      const level = Math.max(
        0,
        Math.min(this.page.length - 1, Math.round(Math.log2(cell / size))),
      );
      const tone = this.tones[level];
      for (let t = 0; t < TURNS; t++) {
        const turn = (t * 2 * Math.PI) / TURNS;
        const c = (Math.cos(turn) * size) / cell;
        const n = (Math.sin(turn) * size) / cell;
        for (let i = 0; i < POINTS; i++) {
          off[i * 2] = Math.round(
            this.spots[i * 2] * c - this.spots[i * 2 + 1] * n,
          );
          off[i * 2 + 1] = Math.round(
            this.spots[i * 2] * n + this.spots[i * 2 + 1] * c,
          );
        }
        for (let y = -my; y < h + my; y += 2)
          for (let x = -mx; x < w + mx; x += 2) {
            let [k, a, b, aa, bb, ab] = [0, 0, 0, 0, 0, 0];
            let score = 0;
            for (let i = 0; i < POINTS; i++) {
              const px = x + off[i * 2];
              const py = y + off[i * 2 + 1];
              if (px >= 0 && py >= 0 && px < w && py < h) {
                const u = tone[i];
                const v = data[py * w + px];
                k++;
                a += u;
                b += v;
                aa += u * u;
                bb += v * v;
                ab += u * v;
              }
              if (i === FIRST - 1 || i === POINTS - 1) {
                if (k < (i + 1) * 0.4) {
                  score = 0;
                  break;
                }
                const va = aa * k - a * a;
                const vb = bb * k - b * b;
                score =
                  va > 0 && vb > k * k * 40
                    ? (ab * k - a * b) / Math.sqrt(va * vb)
                    : 0;
                score *= 0.85 + 0.15 * (k / (i + 1));
                if (score < bar - (i < POINTS - 1 ? 0.18 : 0)) break;
              }
            }
            if (score < bar) continue;
            const near = best.find(
              (o) =>
                Math.hypot(o.x - x, o.y - y) < 5 &&
                Math.abs(Math.log(o.size / size)) < 0.25 &&
                o.turn === t,
            );
            if (near) {
              if (score > near.score)
                Object.assign(near, { score, x, y, size });
            } else best.push({ score, x, y, size, turn: t });
            best.sort((p, q) => q.score - p.score);
            if (best.length > TRIES) {
              best.length = TRIES;
              bar = best[TRIES - 1].score;
            }
          }
      }
    }
    return best.map((o) => {
      const turn = (o.turn * 2 * Math.PI) / TURNS;
      const c = Math.cos(turn) * o.size;
      const n = Math.sin(turn) * o.size;
      const X = (o.x + 0.5) * cell - 0.5;
      const Y = (o.y + 0.5) * cell - 0.5;
      return [
        c,
        -n,
        X - (c * pw) / 2 + (n * ph) / 2,
        n,
        c,
        Y - (n * pw) / 2 - (c * ph) / 2,
        0,
        0,
        1,
      ];
    });
  }
}

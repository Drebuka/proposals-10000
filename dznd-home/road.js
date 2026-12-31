/* a road of parallel stripes that turns corners together */
function road(path, stripes, w = 14, R = 46) {
  const n = stripes.length;
  /* every road starts and ends 4 past its edge, so no hairline shows where two meet */
  const pts = path.map(([x, y], i) => [x, i === 0 ? y - 4 : i === path.length - 1 ? y + 4 : y]);
  return stripes
    .map((c, k) => {
      const d = (k - (n - 1) / 2) * w;
      const dir = [];
      for (let i = 1; i < pts.length; i++) {
        const dx = Math.sign(pts[i][0] - pts[i - 1][0]),
          dy = Math.sign(pts[i][1] - pts[i - 1][1]);
        dir.push([dx, dy]);
      }
      const at = (i) => {
        const a = dir[i - 1] ?? dir[i],
          b = dir[i] ?? dir[i - 1];
        const na = [-a[1], a[0]],
          nb = [-b[1], b[0]];
        const same = a[0] === b[0] && a[1] === b[1];
        return same
          ? [pts[i][0] + na[0] * d, pts[i][1] + na[1] * d]
          : [pts[i][0] + (na[0] + nb[0]) * d, pts[i][1] + (na[1] + nb[1]) * d];
      };
      let s = "";
      pts.forEach((_, i) => {
        const [x, y] = at(i);
        if (i === 0) return (s += `M${x} ${y}`);
        if (i === pts.length - 1) return (s += `L${x} ${y}`);
        const a = dir[i - 1],
          b = dir[i];
        const turn = a[0] * b[1] - a[1] * b[0];
        const r = R - turn * d;
        s += `L${x - a[0] * r} ${y - a[1] * r}A${r} ${r} 0 0 ${turn > 0 ? 1 : 0} ${x + b[0] * r} ${y + b[1] * r}`;
      });
      return `<path d="${s}" stroke="${c}" stroke-width="${w + 0.6}" pathLength="1"/>`;
    })
    .join("");
}

/*
 * The road on a narrow screen: the pictures stand in one column, and the road runs down beside the words, passes
 * under each picture and comes out on its other side. `zones` are the pictures' tops and bottoms with the side the
 * road leaves on. `marks` ties how far down the page the road is to how much of it is drawn, so it goes in at a
 * picture's top and comes out at its foot as the page scrolls.
 */
function weave({ W, H, L, R, from, side, zones, end, bend }) {
  const lane = { l: L, r: R };
  let x = from;
  const pts = [[x, 0]];
  const marks = [[0, 0]];
  let gone = 0;
  const go = (nx, ny) => {
    const [px, py] = pts[pts.length - 1];
    gone += Math.abs(nx - px) + Math.abs(ny - py);
    pts.push([nx, ny]);
  };
  const cross = (y, nx) => {
    if (nx === x) return;
    go(x, y);
    go(nx, y);
    x = nx;
  };
  cross(bend, lane[side]);
  if (x !== from) marks.push([bend * 2, gone + bend]);
  for (const z of zones) {
    const mid = (z.top + z.bottom) / 2;
    const at = gone + z.top - pts[pts.length - 1][1];
    marks.push([z.top, at]);
    cross(mid, lane[z.side]);
    marks.push([z.bottom, gone + z.bottom - pts[pts.length - 1][1]]);
  }
  if (end !== undefined) {
    marks.push([H - bend * 2, gone + H - bend * 2 - pts[pts.length - 1][1]]);
    cross(H - bend, end);
  }
  go(x, H);
  marks.push([H, gone]);
  return { pts, marks: marks.map(([y, d]) => [y, d / gone]) };
}

/** How much of the road is drawn once it has come down to `y`. */
function drawnAt(marks, y) {
  let i = 1;
  while (i < marks.length - 1 && marks[i][0] < y) i++;
  const [y0, d0] = marks[i - 1];
  const [y1, d1] = marks[i];
  return Math.min(1, Math.max(0, d0 + ((y - y0) / (y1 - y0 || 1)) * (d1 - d0)));
}

/*
 * The road that gathers: it sets out as one stripe, and at each crossing after the first another comes in from the
 * edge of the page and joins, until the whole road arrives. `path` goes down and across in turn; `order` is the
 * stripe it starts with, then the ones that join, each on the outside of its crossing so none cuts through another.
 * Gives the drawing, and for each stripe how much of it is drawn by the time the page has come down to a height.
 */
function gather({ path, stripes, order, w, R, width, slack }) {
  const middle = (stripes.length - 1) / 2;
  const line = (pts, lane) => {
    const d = (lane - middle) * w;
    const dir = pts
      .slice(1)
      .map(([x, y], i) => [Math.sign(x - pts[i][0]), Math.sign(y - pts[i][1])]);
    const at = pts.map(([x, y], i) => {
      const a = dir[i - 1] ?? dir[i];
      const b = dir[i] ?? dir[i - 1];
      const same = a[0] === b[0] && a[1] === b[1];
      return [x - (a[1] + (same ? 0 : b[1])) * d, y + (a[0] + (same ? 0 : b[0])) * d];
    });
    let s = `M${at[0]}`;
    let gone = 0;
    let [px, py] = at[0];
    const knots = [];
    const to = (x, y) => {
      gone += Math.abs(x - px) + Math.abs(y - py);
      [px, py] = [x, y];
    };
    at.slice(1, -1).forEach(([x, y], i) => {
      const [a, b] = [dir[i], dir[i + 1]];
      const turn = a[0] * b[1] - a[1] * b[0];
      const r = R - turn * d;
      const [ex, ey] = [x + b[0] * r, y + b[1] * r];
      to(x - a[0] * r, y - a[1] * r);
      knots.push(gone);
      s += `L${px} ${py}A${r} ${r} 0 0 ${turn > 0 ? 1 : 0} ${ex} ${ey}`;
      gone += (Math.PI / 2) * r;
      knots.push(gone);
      [px, py] = [ex, ey];
    });
    to(...at.at(-1));
    return { d: `${s}L${at.at(-1)}`, knots, all: gone };
  };
  /* how far down the page has come as the road enters and leaves each corner; it lingers a little to cross */
  const beats = path.slice(1, -1).flatMap(([, y], i) => {
    if (i % 2 === 0) return [y - R, y - R + slack * 0.25];
    return [y + slack * 0.75, y + R + slack];
  });
  const end = path.at(-1)[1];
  const drawn = [];
  const marks = [];
  order.forEach((lane, k) => {
    let pts = path;
    let times = beats;
    let from = [path[0][1], 0];
    if (k) {
      const corner = 2 * k + 1; // where the k-th crossing begins
      const [[x, y], [nx]] = [path[corner], path[corner + 1]];
      pts = [[nx > x ? -width : 2 * width, y], ...path.slice(corner + 1)];
      times = beats.slice(2 * corner);
      from = [times[0] - slack * 1.4, 0];
    }
    const { d, knots, all } = line(pts, lane);
    drawn.push([lane, d]);
    const m = [from];
    if (k) {
      /* level with the road where the road comes out of the crossing's first corner */
      const [x, nx] = [path[2 * k + 1][0], path[2 * k + 2][0]];
      m.push([beats[4 * k + 1], Math.abs(x + Math.sign(nx - x) * R - pts[0][0])]);
    }
    knots.forEach((g, i) => m.push([times[i], g]));
    m.push([Math.max(end, m.at(-1)[0] + slack * 0.4), all]);
    marks.push(m.map(([y, g]) => [y, g / all]));
  });
  return {
    marks,
    svg: drawn
      .map(
        ([lane, d]) =>
          `<path d="${d}" stroke="${stripes[lane]}" stroke-width="${w + 0.6}" pathLength="1"/>`,
      )
      .join(""),
  };
}

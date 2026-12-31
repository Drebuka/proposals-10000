/*
 * The Lotus '26 yearbook, standing on a studio floor and turning. It's built from the real cover: boards, a rounded
 * spine, pages set in from the edge, and foil that catches the light. Pull it sideways to turn it yourself.
 * A browser that can't draw it keeps the still picture underneath.
 */
(() => {
  const kit = document.getElementById("kit");
  const tome = document.getElementById("tome");
  if (!tome) return;
  const canvas = tome.querySelector("canvas");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [W, H, D, BOARD, ROUND, INSET] = [7.115, 10, 0.86, 0.11, 0.24, 0.17];

  /* ── the book, as triangles: where, which way it faces, where on the cover ── */
  const build = () => {
    const parts = { front: [], back: [], spine: [], board: [], paper: [], floor: [] };
    const quad = (part, [x, y, z], [ax, ay, az], [bx, by, bz]) => {
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const at = (i, j) => [x + i * ax + j * bx, y + i * ay + j * by, z + i * az + j * bz];
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ].forEach(([i, j]) => parts[part].push(...at(i, j), ...n, (i + 1) / 2, (1 - j) / 2));
    };
    const [w, h, d, b] = [W / 2, H / 2, D / 2, BOARD / 2];
    quad("front", [0, 0, d], [w, 0, 0], [0, h, 0]);
    quad("back", [0, 0, -d], [-w, 0, 0], [0, h, 0]);
    for (const z of [d - b, b - d]) {
      quad("board", [w, 0, z], [0, 0, -b], [0, h, 0]);
      quad("board", [0, h, z], [w, 0, 0], [0, 0, -b]);
      quad("board", [0, -h, z], [w, 0, 0], [0, 0, b]);
    }
    quad("board", [0, 0, d - BOARD], [-w, 0, 0], [0, h, 0]);
    quad("board", [0, 0, BOARD - d], [w, 0, 0], [0, h, 0]);
    const [px, py, pz] = [w - INSET / 2, h - INSET, d - BOARD];
    quad("paper", [w - INSET, 0, 0], [0, 0, -pz], [0, py, 0]);
    quad("paper", [-INSET / 2, py, 0], [px, 0, 0], [0, 0, -pz]);
    quad("paper", [-INSET / 2, -py, 0], [px, 0, 0], [0, 0, pz]);
    const STEPS = 24;
    const rib = (i) => {
      const t = (i / STEPS - 0.5) * Math.PI;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      return { x: -w - ROUND * c, z: d * s, n: [-c / ROUND, 0, s / d], u: i / STEPS };
    };
    for (let i = 0; i < STEPS; i++) {
      const [p, q] = [rib(i), rib(i + 1)];
      const v = (r, y) => [r.x, y, r.z, ...r.n, r.u, y > 0 ? 0 : 1];
      parts.spine.push(...v(p, -h), ...v(q, -h), ...v(q, h), ...v(p, -h), ...v(q, h), ...v(p, h));
      for (const y of [h, -h]) {
        const cap = (x, z) => [x, y, z, 0, y, 0, 0, 0];
        parts.board.push(...cap(-w, 0), ...cap(p.x, p.z), ...cap(q.x, q.z));
      }
    }
    quad("floor", [0, -h, 0], [16, 0, 0], [0, 0, -12]);
    return parts;
  };

  const VERTEX = `#version 300 es
  in vec3 at, face; in vec2 on; uniform vec2 turn, tip; uniform vec4 view; uniform bool ground;
  out vec3 p, n, eye; out vec2 uv;
  vec3 spin(vec3 a) {
    if (!ground) a = vec3(turn.x * a.x + turn.y * a.z, a.y, turn.x * a.z - turn.y * a.x);
    return vec3(a.x, tip.x * a.y - tip.y * a.z, tip.y * a.y + tip.x * a.z);
  }
  void main() {
    p = at; uv = on; n = spin(face); vec3 q = spin(at) + vec3(0., view.z, -view.w); eye = q;
    gl_Position = vec4(q.xy * view.xy, -3. * q.z - 120., -q.z);
  }`;
  const PIXEL = `#version 300 es
  precision highp float;
  in vec3 p, n, eye; in vec2 uv; uniform sampler2D cover; uniform int kind; uniform vec2 turn; out vec4 ink;
  float box(vec2 a) {
    a = abs(vec2(turn.x * a.x - turn.y * a.y, turn.y * a.x + turn.x * a.y)) - vec2(${W / 2 + 0.1}, ${D / 2});
    return length(max(a, 0.)) + min(max(a.x, a.y), 0.);
  }
  void main() {
    if (kind == 3) {
      float near = .62 * exp(-2.4 * max(box(p.xz), 0.));
      float far = .3 * smoothstep(5.5, -.5, box(p.xz - vec2(1.5, -1.6)));
      ink = vec4(vec3(.09, .03, .03), 1.) * (1. - (1. - near) * (1. - far));
      return;
    }
    vec3 v = normalize(eye), N = normalize(n);
    if (dot(N, v) > 0.) N = -N;
    float light = .7 + .3 * max(0., dot(N, normalize(vec3(-.42, .3, .86)))) / .86;
    vec3 c = kind == 1 ? vec3(.27, .015, .03) : vec3(.955, .93, .875);
    float gold = 0.;
    if (kind == 0) {
      c = texture(cover, uv).rgb;
      gold = smoothstep(.36, .46, c.g) * smoothstep(.58, .7, c.r);
    } else if (kind == 2) c *= .95 + .05 * sin(p.z * 88.) * sin(p.z * 31. + p.y * .3);
    vec3 R = reflect(v, N);
    float a = R.x + R.y * .22;
    float foil = exp(-pow((a - .42) / .16, 2.)) + .8 * exp(-pow((a + .5) / .2, 2.));
    float sheen = kind == 2 ? 0. : exp(-pow((a - .42) / .42, 2.));
    c = c * light + vec3(1., .86, .55) * gold * foil * .34 + vec3(1., .8, .8) * (1. - gold) * sheen * .045;
    ink = vec4(min(c, 1.), 1.);
  }`;
  const KIND = { front: 0, back: 0, spine: 0, board: 1, paper: 2, floor: 3 };

  const picture = (name) =>
    new Promise((done, fail) => {
      const i = new Image();
      i.crossOrigin = "anonymous"; // a page served in a sandbox can only draw pictures it asked for this way
      i.onload = () => done(i);
      i.onerror = fail;
      i.src = `img/yb-${name}.webp`;
    });

  /** Sets the stage once and gives back draw(degrees), or throws where the book can't be drawn. */
  const stage = async () => {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
    if (!gl) throw new Error("no webgl2");
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, PIXEL],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("no link");
    gl.useProgram(program);
    const u = (name) => gl.getUniformLocation(program, name);
    const [turn, tip, view, ground, kind] = ["turn", "tip", "view", "ground", "kind"].map(u);

    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    const names = ["front", "back", "spine"];
    const covers = {};
    (await Promise.all(names.map(picture))).forEach((image, i) => {
      const t = (covers[names[i]] = gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    });

    const parts = build();
    const runs = [];
    let from = 0;
    for (const part of ["floor", "front", "back", "spine", "board", "paper"]) {
      const count = parts[part].length / 8;
      runs.push({ part, from, count });
      from += count;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array(runs.flatMap((r) => parts[r.part])),
      gl.STATIC_DRAW,
    );
    [
      ["at", 3, 0],
      ["face", 3, 12],
      ["on", 2, 24],
    ].forEach(([name, size, offset]) => {
      const a = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, size, gl.FLOAT, false, 32, offset);
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const LEAN = (6 * Math.PI) / 180;
    gl.uniform2f(tip, Math.cos(LEAN), Math.sin(LEAN));

    return (degrees) => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const [w, h] = [canvas.clientWidth, canvas.clientHeight].map((n) => Math.round(n * dpr));
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const far = 42;
      const zoom = (2 * far) / Math.max(H / 0.74, (W / 0.76) * (h / w));
      gl.uniform4f(view, (zoom * h) / w, zoom, 0.3, far);
      const r = (degrees * Math.PI) / 180;
      gl.uniform2f(turn, Math.cos(r), Math.sin(r));
      for (const { part, from, count } of runs) {
        const floor = part === "floor";
        gl[floor ? "disable" : "enable"](gl.DEPTH_TEST);
        gl.uniform1i(ground, floor ? 1 : 0);
        gl.uniform1i(kind, KIND[part]);
        if (covers[part]) gl.bindTexture(gl.TEXTURE_2D, covers[part]);
        gl.drawArrays(gl.TRIANGLES, from, count);
      }
    };
  };

  /* ── turning: once round in twelve seconds, slower as the front and the back come past ── */
  const ROUND_MS = 12000;
  const pose = (u) => 28 + 360 * u - 16 * Math.sin(4 * Math.PI * u);
  let draw = null;
  let asked = false;
  let seen = false;
  let raf = 0;
  let then = 0;
  let u = 0;
  let hand = 0; // how far it's been turned by hand, in degrees
  let speed = 0;
  let grip = null;
  const worn = () => tome.closest("figure").classList.contains("on");
  const tick = (now) => {
    raf = 0;
    if (!draw || !seen || !worn()) return;
    const dt = Math.min(50, now - then);
    then = now;
    if (!grip) {
      u = (u + dt / ROUND_MS) % 1;
      hand += speed * dt;
      speed *= Math.exp(-dt / 260);
    }
    draw(pose(u) + hand);
    raf = requestAnimationFrame(tick);
  };
  const go = async () => {
    if (!seen || !worn()) return;
    if (!asked) {
      asked = true;
      try {
        draw = await stage();
        draw(pose(0));
        tome.classList.add("live");
      } catch {
        draw = null; // the still picture stays
      }
    }
    if (still || !draw || raf) return;
    then = performance.now();
    raf = requestAnimationFrame(tick);
  };
  kit.addEventListener("wear", () => {
    [u, hand, speed] = [0, 0, 0];
    go();
  });
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    go();
  }).observe(tome);
  new ResizeObserver(() => draw && worn() && draw(pose(u) + hand)).observe(tome);
  canvas.addEventListener("webglcontextlost", () => {
    draw = null;
    tome.classList.remove("live");
  });

  tome.addEventListener("pointerdown", (e) => {
    if (e.button || !e.isPrimary || !draw) return;
    grip = { x: e.clientX, t: e.timeStamp };
    speed = 0;
    tome.setPointerCapture(e.pointerId);
  });
  tome.addEventListener("pointermove", (e) => {
    if (!grip) return;
    const by = (e.clientX - grip.x) * 0.55;
    hand += by;
    speed = by / Math.max(8, e.timeStamp - grip.t);
    grip = { x: e.clientX, t: e.timeStamp };
    if (still) draw(pose(u) + hand);
  });
  const drop = () => (grip = null);
  tome.addEventListener("pointerup", drop);
  tome.addEventListener("pointercancel", drop);
})();

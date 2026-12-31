// A made-up camera for testing: the printed spread, seen by a hand-held phone. ?p=held|shaky|half|slide|quarter|still|off
(() => {
  const q = new URLSearchParams(location.search),
    p = q.get("p") || "held";
  const W = 720,
    H = 1280,
    S = Math.sin,
    T = 2 * Math.PI,
    M = 0.21 / 1240,
    F = H * 0.82;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const gl = c.getContext("webgl", {
    preserveDrawingBuffer: true,
    antialias: true,
  });
  const mk = (t, s) => {
    const o = gl.createShader(t);
    gl.shaderSource(o, s);
    gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS))
      console.log(gl.getShaderInfoLog(o));
    return o;
  };
  const pr = gl.createProgram();
  gl.attachShader(
    pr,
    mk(
      gl.VERTEX_SHADER,
      "attribute vec2 a;varying vec2 v;uniform mat3 m;void main(){vec3 p=m*vec3(a,1.);v=a;gl_Position=vec4(p.xy,0.,p.z);}",
    ),
  );
  gl.attachShader(
    pr,
    mk(
      gl.FRAGMENT_SHADER,
      "precision highp float;varying vec2 v;uniform sampler2D t;uniform float s;float r(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23))+s)*43758.5);}void main(){vec3 c=texture2D(t,v).rgb;c=.1+c*.76;gl_FragColor=vec4(c+(r(gl_FragCoord.xy)-.5)*.05,1.);}",
    ),
  );
  gl.linkProgram(pr);
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const mul = (A, B) =>
    [0, 1, 2].flatMap((r) =>
      [0, 1, 2].map(
        (k) =>
          A[r * 3] * B[k] + A[r * 3 + 1] * B[3 + k] + A[r * 3 + 2] * B[6 + k],
      ),
    );
  const cam = (t) => {
    const a = p === "still" ? 0 : p === "shaky" ? 3 : 1;
    const o = {
      x: a * (0.004 * S(T * 0.6 * t) + 0.0007 * S(T * 7.3 * t + 1)),
      y: a * (0.005 * S(T * 0.43 * t + 2) + 0.0008 * S(T * 8.1 * t)),
      z: 0.36 + a * 0.004 * S(T * 0.3 * t),
      rx: a * (0.012 * S(T * 0.5 * t) + 0.0025 * S(T * 8.7 * t)),
      ry: a * (0.01 * S(T * 0.7 * t + 1) + 0.002 * S(T * 9.2 * t + 2)),
      rz: a * (0.01 * S(T * 0.4 * t) + 0.002 * S(T * 7.9 * t)),
    };
    if (p === "half") o.x -= 0.09;
    if (p === "slide") o.x += 0.13 * S((T * t) / 8);
    if (p === "quarter") {
      o.z -= 0.17;
      o.x += 0.05;
      o.y += 0.03;
    }
    if (p === "off") o.x += t % 8 > 4 ? 0.6 : 0;
    return o;
  };
  const view = (c, iw, ih) => {
    const [ca, sa, cb, sb, cg, sg] = [
      Math.cos(c.rx),
      S(c.rx),
      Math.cos(c.ry),
      S(c.ry),
      Math.cos(c.rz),
      S(c.rz),
    ];
    const R = mul(
      [cg, -sg, 0, sg, cg, 0, 0, 0, 1],
      mul([1, 0, 0, 0, ca, -sa, 0, sa, ca], [cb, 0, sb, 0, 1, 0, -sb, 0, cb]),
    );
    const o = [c.x, c.y, -c.z],
      t = [0, 1, 2].map(
        (r) => -(R[r * 3] * o[0] + R[r * 3 + 1] * o[1] + R[r * 3 + 2] * o[2]),
      );
    const B = [R[0], R[1], t[0], R[3], R[4], t[1], R[6], R[7], t[2]];
    const A = [iw * M, 0, -1860 * M, 0, ih * M, -877 * M, 0, 0, 1]; // unit square of the spread, about the photo page
    return mul([(2 * F) / W, 0, 0, 0, (-2 * F) / H, 0, 0, 0, 1], mul(B, A));
  };
  const img = new Image();
  img.crossOrigin = "anonymous";
  const ready = new Promise((ok) => (img.onload = ok));
  img.src = "spread.jpg";
  const t0 = performance.now();
  const draw = () => {
    const m = view(cam((performance.now() - t0) / 1000), 2480, 1754);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.42, 0.44, 0.47, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix3fv(gl.getUniformLocation(pr, "m"), false, [
      m[0],
      m[3],
      m[6],
      m[1],
      m[4],
      m[7],
      m[2],
      m[5],
      m[8],
    ]);
    gl.uniform1f(gl.getUniformLocation(pr, "s"), Math.random() * 9);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  navigator.mediaDevices.getUserMedia = async () => {
    await ready;
    const x = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, x);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    draw();
    setInterval(draw, 33);
    return c.captureStream(30);
  };
  // how fast it goes, in the corner
  const hud = document.createElement("pre");
  hud.style.cssText =
    "position:fixed;z-index:99;left:8px;bottom:8px;color:#0f0;background:#000a;font:12px monospace;padding:4px";
  addEventListener("DOMContentLoaded", () => document.body.append(hud));
  const Real = Worker;
  let n = 0,
    seen = 0,
    ms = 0,
    sent = 0,
    most = 0;
  window.Worker = class extends Real {
    postMessage(m, t) {
      if (m.type === "frame") sent = performance.now();
      super.postMessage(m, t);
    }
    set onmessage(f) {
      super.onmessage = (e) => {
        if (e.data.type === "place") {
          n++;
          const d = performance.now() - sent;
          ms += d;
          most = Math.max(most, d);
          if (e.data.h) seen++;
        }
        const a = performance.now();
        f(e);
        draw_ += performance.now() - a;
      };
    }
  };
  let draw_ = 0,
    errs = "";
  addEventListener("error", (e) => (errs += e.message + "\n"));
  addEventListener("unhandledrejection", (e) => (errs += e.reason + "\n"));
  setInterval(() => {
    hud.textContent = `${p} ${(n / 2).toFixed(0)} frames/s, seen ${seen}/${n}, tracker ${(ms / Math.max(1, n)).toFixed(1)} ms (most ${most.toFixed(0)}), draw ${(draw_ / Math.max(1, n)).toFixed(1)} ms ${document.querySelector("main")?.dataset.phase}\n${errs}`;
    n = seen = ms = most = draw_ = 0;
  }, 2000);
})();

const CORNERS = `
attribute vec2 at;
varying vec2 uv;
uniform mat3 place; // unit square → screen (with its perspective)
uniform vec4 part;  // the part of the picture used: x, y, width, height, as fractions
void main() {
  vec3 p = place * vec3(at, 1.0);
  gl_Position = vec4(p.xy, 0.0, p.z);
  uv = part.xy + at * part.zw;
}`;
const CAMERA = `
precision mediump float;
varying vec2 uv;
uniform sampler2D picture;
void main() { gl_FragColor = vec4(texture2D(picture, uv).rgb, 1.0); }`;
const FILM = `
precision highp float;
varying vec2 uv;
uniform sampler2D picture;
uniform vec2 size;    // of the film
uniform vec4 pane;    // its picture: middle x, y, half width, half height
uniform vec2 edge;    // round, soft
uniform float there;  // 0 to 1
void main() {
  vec2 d = abs(uv * size - pane.xy) - pane.zw + edge.x;
  float out_ = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - edge.x;
  float a = there * (1.0 - smoothstep(-edge.y, 0.0, out_));
  gl_FragColor = vec4(texture2D(picture, uv).rgb * a, a);
}`;
const GREY = `
precision highp float;
varying vec2 uv;
uniform sampler2D picture;
uniform vec2 pixel;   // one grey pixel, in the picture's fractions
float grey(vec2 p) {
  vec2 q = pixel * 0.25;
  vec3 c = texture2D(picture, p + q).rgb + texture2D(picture, p - q).rgb
         + texture2D(picture, p + vec2(q.x, -q.y)).rgb + texture2D(picture, p + vec2(-q.x, q.y)).rgb;
  return dot(c, vec3(0.299, 0.587, 0.114)) * 0.25;
}
void main() {
  gl_FragColor = vec4(
    grey(uv - vec2(1.5 * pixel.x, 0.0)), grey(uv - vec2(0.5 * pixel.x, 0.0)),
    grey(uv + vec2(0.5 * pixel.x, 0.0)), grey(uv + vec2(1.5 * pixel.x, 0.0)));
}`;
const WHOLE = [2, 0, 0, 0, -2, 0, -1, 1, 1];
const UNTURNED = [2, 0, 0, 0, 2, 0, -1, -1, 1];
export class Stage {
  constructor(canvas, place) {
    this.frames = [];
    this.next = 0;
    this.crop = [0, 0, 1, 1];
    this.shownCrop = [0, 0, 1, 1];
    this.reading = { width: 0, height: 0 };
    this.filmReady = false;
    this.place = place;
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("no WebGL");
    this.gl = gl;
    this.programs = {
      camera: program(gl, CORNERS, CAMERA),
      film: program(gl, CORNERS, FILM),
      grey: program(gl, CORNERS, GREY),
    };
    const square = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.frames = [texture(gl), texture(gl)];
    this.film = texture(gl);
    this.small = texture(gl);
    this.target = gl.createFramebuffer();
  }
  capture(camera, crop, width, height) {
    const { gl } = this;
    const [vw, vh] = [camera.videoWidth, camera.videoHeight];
    this.crop = [crop.x / vw, crop.y / vh, crop.w / vw, crop.h / vh];
    gl.bindTexture(gl.TEXTURE_2D, this.frames[this.next]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, camera);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    if (this.reading.width !== width || this.reading.height !== height) {
      this.reading = { width, height };
      gl.bindTexture(gl.TEXTURE_2D, this.small);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        width / 4,
        height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.small,
        0,
      );
    }
    gl.viewport(0, 0, width / 4, height);
    const p = this.programs.grey;
    this.draw(p, this.frames[this.next], UNTURNED, this.crop, () => {
      gl.uniform2f(
        gl.getUniformLocation(p, "pixel"),
        this.crop[2] / width,
        this.crop[3] / height,
      );
    });
    const out = new Uint8Array(width * height);
    gl.readPixels(0, 0, width / 4, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
  show(film, h, there) {
    const { gl } = this;
    this.shownCrop = this.crop;
    this.paint(this.frames[this.next]);
    this.next = 1 - this.next;
    if (!h || there <= 0) return;
    gl.bindTexture(gl.TEXTURE_2D, this.film);
    if (film.readyState >= 2) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, film);
      this.filmReady = true;
    }
    if (!this.filmReady) return;
    const { page, size, window: w, round, soft } = this.place;
    const { width, height } = this.reading;
    const cols = [
      [page.w, 0, 0],
      [0, page.h, 0],
      [page.x - 0.5, page.y - 0.5, 1],
    ].flatMap(([x, y, one]) => {
      const X = h[0] * x + h[1] * y + h[2] * one;
      const Y = h[3] * x + h[4] * y + h[5] * one;
      const W = h[6] * x + h[7] * y + h[8] * one;
      return [
        (2 * (X + 0.5 * W)) / width - W,
        W - (2 * (Y + 0.5 * W)) / height,
        W,
      ];
    });
    const p = this.programs.film;
    gl.enable(gl.BLEND);
    this.draw(p, this.film, cols, [0, 0, 1, 1], () => {
      gl.uniform2f(gl.getUniformLocation(p, "size"), size.w, size.h);
      gl.uniform4f(
        gl.getUniformLocation(p, "pane"),
        w.x + w.w / 2,
        w.y + w.h / 2,
        w.w / 2,
        w.h / 2,
      );
      gl.uniform2f(gl.getUniformLocation(p, "edge"), round, soft);
      gl.uniform1f(gl.getUniformLocation(p, "there"), there);
    });
    gl.disable(gl.BLEND);
  }
  paint(frame) {
    const { gl } = this;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.draw(this.programs.camera, frame, WHOLE, this.shownCrop);
  }
  draw(p, picture, place, part, more) {
    const { gl } = this;
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.uniformMatrix3fv(gl.getUniformLocation(p, "place"), false, place);
    gl.uniform4fv(gl.getUniformLocation(p, "part"), part);
    more?.();
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "at");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(p) ?? "shader");
  return p;
}
function texture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}

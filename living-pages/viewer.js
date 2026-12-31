import { coverCrop, readingSize } from "./geometry.js";
import { Stage } from "./stage.js";
const HOLD_MS = 90;
const FADE_MS = 260;
const LOST_MS = 700;
const RISE_MS = 220;
const SHARP = [400, 320, 256];
const SLOW_MS = 30;
export class Viewer {
  constructor(page, parts, on) {
    this.worker = null;
    this.ready = false;
    this.broken = false;
    this.stage = null;
    this.stream = null;
    this.beat = 0;
    this.running = false;
    this.busy = false;
    this.sentAt = 0;
    this.took = 0;
    this.sharp = 0;
    this.seenAt = 0;
    this.there = 0;
    this.drawnAt = 0;
    this.h = null;
    this.inView = false;
    this.page = page;
    this.parts = parts;
    this.on = on;
  }
  load() {
    this.worker?.terminate();
    this.ready = this.broken = false;
    const fail = () => {
      if (this.worker !== w) return;
      this.broken = true;
      if (this.running) {
        this.close();
        this.on.failed();
      }
    };
    const w = new Worker(new URL("./tracker.worker.js", import.meta.url), {
      type: "module",
    });
    this.worker = w;
    w.onerror = w.onmessageerror = fail;
    w.onmessage = ({ data }) => {
      if (this.worker !== w) return;
      if (data.type === "ready") this.ready = true;
      else this.placed(data.h);
    };
    greyImage(
      this.page.page.src,
      this.page.page.width,
      this.page.page.height,
    ).then(
      (page) => this.worker === w && this.post({ type: "page", page }, page),
      fail,
    );
  }
  async open() {
    if (this.broken || !this.worker) this.load();
    const { canvas, camera } = this.parts;
    this.stage ??= new Stage(canvas, this.page.film.place);
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    });
    this.stream = stream;
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (this.stream !== stream) return;
      this.close();
      this.on.gone();
    });
    camera.srcObject = stream;
    await camera.play();
    if (this.stream !== stream) return;
    this.running = true;
    this.look();
    this.wait();
  }
  close() {
    this.running = false;
    this.beat++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.parts.camera.srcObject = null;
  }
  look() {
    this.busy = this.inView = false;
    this.there = this.seenAt = this.took = 0;
    this.h = null;
    this.worker?.postMessage({ type: "reset" });
  }
  destroy() {
    this.close();
    this.worker?.terminate();
    this.worker = null;
  }
  post(m, bytes) {
    this.worker?.postMessage(m, [bytes.data.buffer]);
  }
  wait() {
    const beat = ++this.beat;
    const { camera } = this.parts;
    const go = () => {
      if (beat !== this.beat || !this.running) return;
      this.take();
      this.wait();
    };
    if (camera.requestVideoFrameCallback) camera.requestVideoFrameCallback(go);
    else requestAnimationFrame(go);
  }
  take() {
    const { canvas, camera } = this.parts;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (
      this.busy ||
      !this.ready ||
      !this.stage ||
      !camera.videoWidth ||
      !w ||
      !h ||
      document.hidden
    )
      return;
    const k = Math.min(window.devicePixelRatio || 1, 2, 1920 / Math.max(w, h));
    const [cw, ch] = [Math.round(w * k), Math.round(h * k)];
    if (canvas.width !== cw || canvas.height !== ch)
      [canvas.width, canvas.height] = [cw, ch];
    const { width, height } = readingSize(w, h, SHARP[this.sharp]);
    this.sentAt = performance.now();
    const data = this.stage.capture(
      camera,
      coverCrop(camera.videoWidth, camera.videoHeight, w, h),
      width,
      height,
    );
    this.busy = true;
    const frame = { data, width, height };
    this.post({ type: "frame", frame }, frame);
  }
  placed(h) {
    this.busy = false;
    if (!this.running || !this.stage || !this.sentAt) return;
    const now = performance.now();
    const since = Math.min(100, now - (this.drawnAt || now));
    if (h) {
      if (this.h) {
        this.took += 0.1 * (now - this.sentAt - this.took);
        if (this.took > SLOW_MS && this.sharp < SHARP.length - 1) {
          this.sharp++;
          this.took = 0;
        }
      }
      this.h = h;
      this.seenAt = now;
      if (this.parts.film.readyState >= 2)
        this.there = Math.min(1, this.there + since / RISE_MS);
      if (!this.inView) {
        this.inView = true;
        this.on.seen();
      }
    } else if (this.inView) {
      const gone = now - this.seenAt;
      if (gone < HOLD_MS) return;
      this.there = Math.max(0, this.there - since / FADE_MS);
      if (gone > LOST_MS) {
        this.inView = false;
        this.on.lost();
      }
    }
    this.drawnAt = now;
    if (this.inView) this.stage.show(this.parts.film, this.h, this.there);
  }
}
async function greyImage(src, width, height) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  g.drawImage(img, 0, 0, width, height);
  const { data: rgba } = g.getImageData(0, 0, width, height);
  const data = new Uint8Array(width * height);
  for (let i = 0, k = 0; i < data.length; i++, k += 4)
    data[i] = (rgba[k] * 77 + rgba[k + 1] * 150 + rgba[k + 2] * 29) >> 8;
  return { data, width, height };
}

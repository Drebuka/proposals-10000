/*
 * DZN.doc Vol. 1, turned by hand. A laptop shows the magazine open, two pages at a time; a phone shows one page and
 * moves across the spread before it turns. Seven sheets, fourteen pages: sheet i has page 2i+1 on its front and
 * 2i+2 on its back. The sheet being turned is cut into strips so it bends like paper.
 */
(() => {
  const el = (id) => document.getElementById(id);
  const [mag, desk, book, where, back, next, closer, closeup] = [
    "mag",
    "desk",
    "book",
    "where",
    "back",
    "next",
    "closer",
    "closeup",
  ].map(el);
  if (!mag) return;
  const names = JSON.parse(el("doc-pages").textContent);
  const last = names.length;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const one = matchMedia("(max-width: 48rem)");
  const [left, right, leaf] = [".left", ".right", ".leaf"].map((q) => book.querySelector(q));
  const film = right.querySelector("video");
  const src = (n) => `img/doc/p${String(n).padStart(2, "0")}.webp`;

  /* the bending sheet */
  const STRIPS = 10;
  const strips = [];
  for (let i = 0, into = leaf; i < STRIPS; i++) {
    const s = document.createElement("div");
    s.append(document.createElement("i"), document.createElement("i"));
    into.append(s);
    strips.push(s);
    into = s;
  }
  const cut = () => {
    const pw = book.offsetWidth / 2;
    const w = pw / STRIPS;
    strips.forEach((s, i) => {
      s.style.width = `${w}px`;
      if (i) s.style.left = `${w}px`;
      const [front, rear] = s.children;
      front.style.backgroundSize = rear.style.backgroundSize = `${pw}px 100%`;
      front.style.backgroundPosition = `${-i * w}px 0`;
      rear.style.backgroundPosition = `${(i + 1) * w - pw + 2}px 0`;
    });
  };
  new ResizeObserver(cut).observe(book);

  const turned = (p) => Math.floor(p / 2);
  /* where the magazine sits: a cover alone in the middle, or the page being read in the middle */
  const place = (p) => {
    if (one.matches) return p % 2 ? -25 : 25;
    return p === 1 ? -25 : p === last ? 25 : 0;
  };
  const put = (side, n) => {
    const on = n >= 1 && n <= last;
    side.hidden = !on;
    const img = side.querySelector("img");
    if (!on || side.dataset.n === String(n)) return;
    side.dataset.n = n;
    img.src = src(n);
    img.alt = `DZN.doc Vol. 1: ${names[n - 1]}`;
  };
  let sheet = -1;
  const load = (i) => {
    if (sheet === i) return;
    sheet = i;
    strips.forEach((s) => {
      s.children[0].style.backgroundImage = `url(${src(2 * i + 1)})`;
      s.children[1].style.backgroundImage = `url(${src(2 * i + 2)})`;
    });
  };
  /* m: how far the sheet has gone, 0 on the right, 1 on the left; the edge in the hand goes first */
  const bend = (m, forward) => {
    const slow = 180 * m ** 1.7;
    const fast = 180 * (1 - (1 - m) ** 1.7);
    const [root, edge] = forward ? [slow, fast] : [fast, slow];
    let was = 0;
    strips.forEach((s, i) => {
      const a = root + ((edge - root) * i) / (STRIPS - 1);
      s.style.transform = `rotateY(${was - a}deg) translateZ(${i ? 0.1 : 0}px)`;
      s.style.setProperty("--s", (Math.sin((a * Math.PI) / 180) * 0.3).toFixed(3));
      was = a;
    });
  };

  let at = 1; // the page being read
  let move = null; // { to, k, end }: a turn under way, and whether it ends turned (1) or falls back (0)
  let raf = 0;
  let filming = 0;

  const draw = () => {
    const to = move ? move.to : at;
    const k = move ? move.k : 1;
    const a = turned(at);
    const b = turned(to);
    book.style.setProperty("--at", `${place(at) + (place(to) - place(at)) * k}%`);
    mag.classList.toggle("open", b > 0 || (a > 0 && k < 0.5));
    if (move && a !== b) {
      const i = Math.min(a, b);
      const m = b > a ? k : 1 - k;
      put(left, 2 * i);
      put(right, 2 * i + 3);
      load(i);
      leaf.hidden = false;
      bend(m, b > a);
      const cast = Math.sin(m * Math.PI) * 0.14;
      right.style.setProperty("--cast", m < 0.5 ? cast : 0);
      left.style.setProperty("--cast", m < 0.5 ? 0 : cast);
    } else {
      put(left, 2 * b);
      put(right, 2 * b + 1);
      leaf.hidden = true;
      right.style.setProperty("--cast", 0);
      left.style.setProperty("--cast", 0);
    }
  };
  const near = (p) => {
    for (let n = p - 3; n <= p + 5; n++) if (n >= 1 && n <= last) new Image().src = src(n);
  };
  /* the page about Living Pages does what it says: its photograph plays */
  const roll = () => {
    clearTimeout(filming);
    const here = !move && right.dataset.n === "11" && (!one.matches || at === 11);
    if (!here) {
      right.classList.remove("film");
      film.pause();
    } else if (!still)
      filming = setTimeout(
        () =>
          film.play().then(
            () => right.classList.add("film"),
            () => {},
          ),
        700,
      );
  };
  const rest = () => {
    move = null;
    draw();
    const t = turned(at);
    const open = !one.matches && t > 0 && at < last;
    const pair = [names[2 * t - 1], names[2 * t]];
    where.textContent = open
      ? pair[0] === "DZND"
        ? pair[1]
        : `${pair[0]}, ${pair[1][0].toLowerCase()}${pair[1].slice(1)}`
      : names[at - 1];
    back.disabled = at === 1;
    next.disabled = at === last;
    near(at);
    roll();
  };
  const step = (dir) => {
    if (one.matches) return Math.min(last, Math.max(1, at + dir));
    return Math.min(last, Math.max(1, 2 * (turned(at) + dir)));
  };
  /** Carries a turn from where it is to `end` (1 turns the page, 0 lets it fall back). */
  const carry = (end) => {
    cancelAnimationFrame(raf);
    move.end = end;
    roll();
    const from = move.k;
    const flips = turned(at) !== turned(move.to);
    const ms = still ? 0 : (flips ? 950 : 450) * Math.max(0.35, Math.abs(end - from));
    const t0 = performance.now();
    const tick = (now) => {
      const x = ms ? Math.min(1, Math.max(0, now - t0) / ms) : 1;
      const eased = from ? 1 - (1 - x) ** 3 : x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
      move.k = from + (end - from) * eased;
      if (x < 1) {
        draw();
        raf = requestAnimationFrame(tick);
        return;
      }
      if (end) at = move.to;
      rest();
    };
    tick(t0);
  };
  const finish = () => {
    if (!move) return;
    cancelAnimationFrame(raf);
    if (move.end) at = move.to;
    rest();
  };
  let touched = false;
  const go = (dir) => {
    touched = true;
    finish();
    const to = step(dir);
    if (to === at) return;
    move = { to, k: 0 };
    carry(1);
  };

  back.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  });

  /* by hand: pull a page across, or tap the side you want */
  let grip = null;
  desk.addEventListener("pointerdown", (e) => {
    if (e.button || !e.isPrimary) return;
    grip = { x: e.clientX, y: e.clientY, t: e.timeStamp, dir: 0 };
  });
  desk.addEventListener("pointermove", (e) => {
    if (!grip) return;
    const dx = e.clientX - grip.x;
    if (!grip.dir) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - grip.y)) return;
      touched = true;
      finish();
      grip.dir = dx < 0 ? 1 : -1;
      const to = step(grip.dir);
      if (to === at) {
        grip = null;
        return;
      }
      desk.setPointerCapture(e.pointerId);
      move = { to, k: 0 };
      roll();
    }
    const flips = turned(at) !== turned(move.to);
    const reach = (book.offsetWidth / 2) * (flips && !one.matches ? 1.7 : 1);
    move.k = Math.min(0.999, Math.max(0.001, (-dx * grip.dir) / reach));
    draw();
  });
  const drop = (e) => {
    if (!grip) return;
    const { dir, x, t } = grip;
    grip = null;
    if (dir) {
      const speed = ((x - e.clientX) * dir) / Math.max(1, e.timeStamp - t);
      carry(e.type === "pointerup" && (move.k > 0.3 || speed > 0.45) ? 1 : 0);
    } else if (e.type === "pointerup") {
      const r = desk.getBoundingClientRect();
      const mid = r.left + r.width / 2;
      go(at === 1 || (at < last && e.clientX > mid) ? 1 : -1);
    }
  };
  desk.addEventListener("pointerup", drop);
  desk.addEventListener("pointercancel", drop);

  /* up close, to read */
  closer.addEventListener("click", () => {
    finish();
    const t = turned(at);
    const pages = one.matches ? [at] : [2 * t, 2 * t + 1].filter((n) => n >= 1 && n <= last);
    closeup.lastElementChild.replaceChildren(
      ...pages.map((n) =>
        Object.assign(new Image(1240, 1755), {
          src: src(n),
          alt: `DZN.doc Vol. 1: ${names[n - 1]}`,
        }),
      ),
    );
    closeup.showModal();
    closeup.scrollTo(0, 0);
  });

  one.addEventListener("change", () => {
    finish();
    if (!one.matches) at = 2 * turned(at) || 1;
    rest();
  });
  cut();
  rest();
  /* the cover lifts once, so it's plain that it opens */
  if (!still)
    setTimeout(() => {
      if (touched || move) return;
      move = { to: step(1), k: 0 };
      const t0 = performance.now();
      const lift = (now) => {
        if (touched || !move) return;
        const x = Math.min(1, Math.max(0, now - t0) / 1300);
        move.k = Math.sin(x * Math.PI) * 0.13;
        if (x < 1) {
          draw();
          raf = requestAnimationFrame(lift);
        } else rest();
      };
      lift(t0);
    }, 900);
})();

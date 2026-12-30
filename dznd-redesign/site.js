const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const base = document.documentElement.dataset.base ?? "";

/** Calls `fn(visible)` as an element comes and goes, so nothing runs off screen. */
const onView = (el, fn, options) => {
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => fn(e.isIntersecting)),
    options,
  );
  io.observe(el);
};

/* ── menu (phones) ── */
const menu = $(".menu");
if (menu) {
  const set = (open) => {
    document.body.classList.toggle("open", open);
    menu.setAttribute("aria-expanded", String(open));
    menu.textContent = open ? "Close" : "Menu";
  };
  menu.addEventListener("click", () =>
    set(!document.body.classList.contains("open")),
  );
  $("#nav").addEventListener(
    "click",
    (e) => e.target.closest("a") && set(false),
  );
  addEventListener("keydown", (e) => e.key === "Escape" && set(false));
}

/* the bar marks the section on screen */
const places = $$("main section[id]");
if (places.length) {
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        const link = $(`.bar nav a[href="#${e.target.id}"]`);
        if (!link) continue;
        if (e.isIntersecting) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
    },
    { rootMargin: "-50% 0px -50% 0px" },
  );
  places.forEach((p) => io.observe(p));
}

/* ── the opening's pictures change, each door in its own time ── */
if (!still)
  $$("[data-turn]").forEach((door) => {
    const pics = $$("img", door);
    let at = 0;
    let timer;
    onView(door, (seen) => {
      clearInterval(timer);
      if (!seen) return;
      timer = setInterval(() => {
        if (document.hidden) return;
        const next = (at + 1) % pics.length;
        if (!pics[next].complete) return;
        pics[at].classList.remove("on");
        pics[next].classList.add("on");
        at = next;
      }, Number(door.dataset.turn));
    });
  });

/* ── PLAY's characters ── */
const { directors, letters } = window.PIXELS ?? { directors: {}, letters: {} };
const cast = [
  "ada",
  "olopa",
  "pepe",
  "rookie",
  "omog",
  "agbede",
  "yaji",
  "obtainer",
  "studio",
  "labs",
  "house",
];

function sprite(ctx, id, frame, x, y, px) {
  const { c, f } = directors[id];
  f[frame].forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const n = Number(row[i]);
      if (!n) continue;
      ctx.fillStyle = c[n - 1];
      ctx.fillRect(x + i * px, y + j * px, px, px);
    }
  });
}

function pixelText(ctx, text, x, y, px, colour) {
  ctx.fillStyle = colour;
  for (const ch of text) {
    const g = letters[ch];
    if (g)
      [...g].forEach((row, j) => {
        const bits = Number(row);
        for (let i = 0; i < 3; i++)
          if (bits & (4 >> i)) ctx.fillRect(x + i * px, y + j * px, px, px);
      });
    x += 4 * px;
  }
}
const textWidth = (text, px) => (text.length * 4 - 1) * px;

/* they walk along the top of PLAY */
const walkers = $("#walkers");
if (walkers) {
  const ctx = walkers.getContext("2d");
  const px = 4;
  const H = 80;
  let w = 0;
  const size = () => {
    w = walkers.clientWidth;
    walkers.width = w;
    walkers.height = H;
  };
  size();
  addEventListener("resize", size);
  const people = cast.map((id, i) => ({
    id,
    x: 90 + i * 150,
    v: 22 + ((i * 7) % 5) * 5,
    jump: 0,
  }));
  const draw = (t) => {
    ctx.clearRect(0, 0, w, H);
    const span = Math.max(w + 128, people.length * 150);
    for (const p of people) {
      const x = Math.round((p.x % span) - 64);
      const lift = p.jump ? Math.round(Math.sin(p.jump * Math.PI) * 16) : 0;
      sprite(
        ctx,
        p.id,
        still ? 0 : 2 + (Math.floor(t / 190 + p.v) % 2),
        x,
        H - 64 - lift,
        px,
      );
    }
  };
  let raf;
  let last = 0;
  const tick = (t) => {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    for (const p of people) {
      p.x += p.v * dt;
      if (p.jump) p.jump = p.jump + dt * 2.6 >= 1 ? 0 : p.jump + dt * 2.6;
    }
    draw(t);
    raf = requestAnimationFrame(tick);
  };
  if (still) draw(0);
  else {
    onView(walkers, (seen) => {
      cancelAnimationFrame(raf);
      if (seen) raf = requestAnimationFrame(tick);
    });
    walkers.addEventListener("pointermove", (e) => {
      const at = e.clientX - walkers.getBoundingClientRect().left;
      const span = Math.max(w + 128, people.length * 150);
      for (const p of people) {
        const x = (p.x % span) - 64;
        if (at > x && at < x + 64 && !p.jump) p.jump = 0.01;
      }
    });
  }
}

/* the Play door: one of them close up, then the next */
const crowd = $("#crowd");
if (crowd) {
  const ctx = crowd.getContext("2d");
  let n = 0;
  let who = 0;
  const draw = () => {
    const box = crowd.getBoundingClientRect();
    const px = Math.max(8, Math.floor((box.width * 0.86) / 16));
    crowd.width = Math.round(box.width);
    crowd.height = Math.round(box.height);
    const x = Math.round((box.width - px * 16) / 2);
    sprite(
      ctx,
      cast[who],
      n % 14 === 13 ? 1 : 0,
      x,
      Math.round(box.height * 0.16) + (n % 6 < 3 ? 0 : px / 2),
      px,
    );
  };
  let timer;
  onView(crowd, (seen) => {
    clearInterval(timer);
    draw();
    if (!seen || still) return;
    timer = setInterval(() => {
      n++;
      if (n % 16 === 0) who = (who + 1) % cast.length;
      draw();
    }, 200);
  });
  new ResizeObserver(draw).observe(crowd);
}

/* ── The Drop, small enough to try here ── */
const drop = $("#drop");
if (drop) {
  const canvas = $("canvas", drop);
  const ctx = canvas.getContext("2d");
  const W = 200;
  const H = 270;
  const S = 3;
  canvas.width = W * S;
  canvas.height = H * S;
  ctx.setTransform(S, 0, 0, S, 0, 0);
  const inks = getComputedStyle(document.documentElement);
  const bg =
    inks.getPropertyValue("--lcd-bg").trim() || "oklch(0.82 0.075 110)";
  const mid = "oklch(0.6 0.065 115)";
  const ink = "oklch(0.25 0.03 125)";
  const BOX = 16;
  const FLOOR = H - 22;
  let mode = "ready";
  let stack, move, falls, score, best, view, note;
  best = 0;
  const reset = () => {
    stack = [{ x: 60, w: 80 }];
    move = { x: 0, w: 80, dir: 1, y: 0, falling: false };
    falls = [];
    score = 0;
    view = 0;
    note = 0;
  };
  reset();

  const crate = (x, y, w, tone = ink) => {
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, w, BOX);
    ctx.fillStyle = bg;
    for (let i = 0; i < w - 3; i += BOX) {
      const cw = Math.min(BOX, w - i) - 3;
      if (cw < 2) break;
      ctx.fillRect(x + i + 2, y + 2, cw - 1, BOX - 4);
      ctx.fillStyle = tone;
      for (let k = 0; k < BOX - 4; k++) {
        const at = Math.round((k / (BOX - 5)) * (cw - 3));
        ctx.fillRect(x + i + 2 + at, y + 2 + k, 2, 1);
        ctx.fillRect(x + i + cw - 1 - at, y + 2 + k, 2, 1);
      }
      ctx.fillStyle = bg;
    }
  };
  const top = () => FLOOR - stack.length * BOX + view;

  const place = () => {
    const under = stack[stack.length - 1];
    let left = Math.max(move.x, under.x);
    let right = Math.min(move.x + move.w, under.x + under.w);
    if (right - left < 3) {
      falls.push({ x: move.x, y: top() - BOX, w: move.w, v: 40 });
      mode = "over";
      best = Math.max(best, score);
      return;
    }
    if (Math.abs(move.x - under.x) <= 3) {
      left = under.x;
      right = under.x + under.w;
      note = 1;
      score += 200;
    } else {
      const cut =
        move.x < under.x
          ? { x: move.x, w: left - move.x }
          : { x: right, w: move.x + move.w - right };
      falls.push({ ...cut, y: top() - BOX, v: 0 });
      score += 100;
    }
    stack.push({ x: left, w: right - left });
    move = {
      x: move.dir > 0 ? W - (right - left) : 0,
      w: right - left,
      dir: -move.dir,
      y: 0,
      falling: false,
    };
  };

  const draw = () => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // the venue, faint, behind
    ctx.fillStyle = mid;
    [18, 34, 26, 48, 30, 40, 22, 36, 28, 44].forEach((h, i) =>
      ctx.fillRect(i * 20 + 2, FLOOR - h + view * 0.4, 16, h),
    );
    ctx.fillStyle = ink;
    ctx.fillRect(0, FLOOR + view, W, 2);
    stack.forEach((b, i) =>
      crate(
        Math.round(b.x),
        Math.round(FLOOR - (i + 1) * BOX + view),
        Math.round(b.w),
      ),
    );
    falls.forEach((b) =>
      crate(Math.round(b.x), Math.round(b.y), Math.max(4, Math.round(b.w))),
    );
    if (mode !== "over") {
      const y = move.falling ? move.y : 46;
      crate(Math.round(move.x), Math.round(y), Math.round(move.w));
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, 34);
    pixelText(ctx, "SCORE", 10, 10, 1, ink);
    pixelText(ctx, String(score).padStart(6, "0"), 10, 18, 2, ink);
    pixelText(ctx, "HIGH", W - 10 - textWidth("000000", 2), 10, 1, ink);
    pixelText(
      ctx,
      String(best).padStart(6, "0"),
      W - 10 - textWidth("000000", 2),
      18,
      2,
      ink,
    );
    const say =
      mode === "ready"
        ? "TAP TO BEGIN"
        : mode === "over"
          ? "ONE MORE"
          : note > 0
            ? "PERFECT"
            : "";
    if (say) {
      const tw = textWidth(say, 3);
      ctx.fillStyle = bg;
      ctx.fillRect((W - tw) / 2 - 8, 92, tw + 16, 31);
      pixelText(ctx, say, Math.round((W - tw) / 2), 100, 3, ink);
    }
  };

  let raf;
  let last = 0;
  const tick = (t) => {
    const dt = Math.min(0.04, (t - last) / 1000);
    last = t;
    const speed = 70 + stack.length * 5;
    if (mode !== "over") {
      if (move.falling) {
        move.y += 620 * dt;
        if (move.y >= top() - BOX) place();
      } else {
        move.x += move.dir * speed * dt;
        if (move.x <= 0 || move.x + move.w >= W) {
          move.dir *= -1;
          move.x = Math.max(0, Math.min(W - move.w, move.x));
        }
      }
    }
    falls.forEach((b) => {
      b.v += 500 * dt;
      b.y += b.v * dt;
    });
    falls = falls.filter((b) => b.y < H + 20);
    view +=
      (Math.max(0, (stack.length - 6) * BOX) - view) * Math.min(1, dt * 5);
    note = Math.max(0, note - dt * 1.3);
    draw();
    raf = requestAnimationFrame(tick);
  };
  const press = () => {
    if (mode === "over") {
      reset();
      mode = "play";
    } else if (mode === "ready") mode = "play";
    else if (!move.falling) {
      move.falling = true;
      move.y = 46;
    }
  };
  drop.addEventListener("pointerdown", (e) => e.button === 0 && press());
  drop.addEventListener("keydown", (e) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      press();
    }
  });
  onView(drop, (seen) => {
    cancelAnimationFrame(raf);
    if (seen) raf = requestAnimationFrame(tick);
  });
  draw();
}

/* ── Studio: the held picture changes hands as each sheet reaches the middle ── */
const plane = $("#plane");
if (plane) {
  const sheets = $$("#sheets > li");
  let shown = -1;
  const show = (i) => {
    if (i === shown) return;
    const li = sheets[i];
    const el = document.createElement("div");
    el.className = shown < 0 || still ? "plane" : "plane enter";
    el.style.setProperty("--tint", li.style.getPropertyValue("--tint"));
    el.innerHTML = `<img src="${li.dataset.img}" alt=""><i></i>`;
    plane.append(el);
    while (plane.children.length > 2) plane.firstElementChild.remove();
    shown = i;
  };
  show(0);
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => e.isIntersecting && show(sheets.indexOf(e.target))),
    { rootMargin: "-50% 0px -50% 0px" },
  );
  sheets.forEach((s) => io.observe(s));
  sheets.forEach((s) => (new Image().src = s.dataset.img));
}

/* ── Labs: each product doing its own job ── */
const products = [
  {
    id: "eventos",
    name: "eventOS",
    what: "Event operating system",
    stage: "#0d0d0b",
    on: "#fff",
    href: "https://dznd.studio/labs/eventos",
    kind: "scan",
    does: [
      ["Valid", "scan-valid.webp"],
      ["Already used", "scan-already-used.webp"],
      ["Wrong event", "scan-wrong-event.webp"],
      ["Manual review", "scan-manual-review.webp"],
    ],
  },
  {
    id: "xcrotrust",
    name: "XcroTrust",
    what: "Escrow payments",
    stage: "#0b1d30",
    on: "#fff",
    href: "https://dznd.studio/studio/xcrotrust",
    kind: "phone",
    does: [
      ["Welcome", "xcro-welcome.svg"],
      ["Home", "xcro-dashboard.svg"],
      ["New lock", "xcro-new-lock.svg"],
      ["Transaction", "xcro-transaction.svg"],
      ["Chat", "xcro-chat.svg"],
    ],
  },
  {
    id: "brightside",
    name: "Brightside",
    what: "Which Brightside are you?",
    stage: "#ffd9e8",
    on: "#4a0f33",
    href: "https://brightsidecorp.shop",
    kind: "card",
    does: [
      ["The It Girl", "girl-the-it-girl.webp"],
      ["The Main Character", "girl-the-main-character.webp"],
      ["The Wild Card", "girl-the-wild-card.webp"],
      ["Soft Life", "girl-soft-life.webp"],
    ],
  },
];

$$("[data-stage]").forEach((stage) => {
  const own = products.filter((p) =>
    stage.dataset.only.split(",").includes(p.id),
  );
  const tabs = document.createElement("div");
  tabs.className = "pick";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Products");
  const acts = own.map((p) => {
    const act = document.createElement("div");
    act.className = "act";
    act.id = `act-${p.id}`;
    act.setAttribute("role", "tabpanel");
    act.setAttribute("aria-labelledby", `tab-${p.id}`);
    act.innerHTML = `
      <div>
        <h3 class="name">${p.name}</h3>
        <p class="lede">${p.what}</p>
        <div class="do">${p.does.map(([l], i) => `<button type="button" aria-pressed="${!i}">${l}</button>`).join("")}</div>
        <a class="go" href="${p.href}"><span>${p.kind === "card" ? "brightsidecorp.shop" : `Open ${p.name}`}</span></a>
      </div>
      <div class="show ${p.kind}"><img src="${base}img/${p.does[0][1]}" alt="${p.name}, ${p.does[0][0]}" ${p === own[0] ? "" : 'loading="lazy"'}></div>`;
    const show = $(".show", act);
    const img = $("img", show);
    const buttons = $$(".do button", act);
    let at = 0;
    const go = (i) => {
      at = i;
      buttons.forEach((b, j) =>
        b.setAttribute("aria-pressed", String(i === j)),
      );
      const swap = () => {
        img.src = `${base}img/${p.does[i][1]}`;
        img.alt = `${p.name}, ${p.does[i][0]}`;
        show.classList.remove("run");
      };
      if (p.kind !== "scan" || still) return swap();
      show.classList.remove("run");
      void show.offsetWidth;
      show.classList.add("run");
      setTimeout(swap, 640);
    };
    buttons.forEach((b, i) => b.addEventListener("click", () => go(i)));
    if (p.kind !== "scan") {
      img.style.cursor = "pointer";
      img.addEventListener("click", () => go((at + 1) % p.does.length));
    }
    return act;
  });
  const pick = (i) => {
    const p = own[i];
    stage.style.setProperty("--stage", p.stage);
    stage.style.setProperty("--on", p.on);
    acts.forEach((a, j) => (a.hidden = i !== j));
    $$("button", tabs).forEach((b, j) => {
      b.setAttribute("aria-selected", String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
  };
  own.forEach((p, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = `tab-${p.id}`;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", `act-${p.id}`);
    b.textContent = p.name;
    b.addEventListener("click", () => pick(i));
    b.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      const to = (i + step + own.length) % own.length;
      pick(to);
      tabs.children[to].focus();
    });
    tabs.append(b);
  });
  stage.append(tabs, ...acts);
  pick(0);
});

/* ── anything on a rail can be pulled with the mouse ── */
$$(".rail").forEach((rail) => {
  let from = null;
  rail.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    from = { x: e.clientX, left: rail.scrollLeft };
  });
  addEventListener("pointermove", (e) => {
    if (!from) return;
    rail.classList.add("held-down");
    rail.scrollLeft = from.left - (e.clientX - from.x);
  });
  addEventListener("pointerup", () => {
    from = null;
    rail.classList.remove("held-down");
  });
  rail.addEventListener("dragstart", (e) => e.preventDefault());
});

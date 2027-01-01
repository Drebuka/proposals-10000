const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("js");

/** Calls `fn(visible)` as an element comes and goes, so nothing runs off screen. */
const onView = (el, fn, options) => {
  const io = new IntersectionObserver((es) => es.forEach((e) => fn(e.isIntersecting)), options);
  io.observe(el);
};

/* ── what opens over a page (a service, a page of the book, Start a project) is a step in the browser's history ──
 * Back, on the page, in the browser or on the phone, goes one step and lands exactly where you were. Close goes all
 * the way out. state.over holds what is open, lowest first: its id, and n, how many steps back it began. */
const over = {
  get stack() {
    return history.state?.over ?? [];
  },
  url(stack) {
    const named = stack.find((l) => l.id.startsWith("svc-"));
    return location.pathname + location.search + (named ? `#${named.id}` : "");
  },
  /** Opens a dialog over the page. `more` is kept with the step, and comes back to `draw`. */
  open(box, more = {}) {
    if (box.open) return;
    const stack = [...over.stack, { id: box.id, n: 1 }];
    history.pushState({ ...more, over: stack }, "", over.url(stack));
    over.show(box);
  },
  /** One more step inside the top dialog. */
  on(more) {
    const stack = over.stack.map((l, i, all) => (i === all.length - 1 ? { ...l, n: l.n + 1 } : l));
    history.pushState({ ...more, over: stack, inside: true }, "", over.url(stack));
  },
  show(box) {
    box.showModal();
    if (box.matches(".full, .closeup")) box.scrollTop = 0;
  },
  /** Close: this dialog and anything over it, and every step they took. */
  leave(box) {
    const stack = over.stack;
    const at = stack.findIndex((l) => l.id === box.id);
    if (at < 0) return box.close();
    const gone = stack.slice(at).reverse();
    const steps = gone.reduce((n, l) => n + l.n, 0);
    gone.forEach((l) => document.getElementById(l.id)?.close());
    if (steps) history.go(-steps);
    else history.replaceState(null, "", over.url([]));
  },
  /** Back: one step. Something opened straight from another page goes back to that page. */
  back(box) {
    const top = over.stack.at(-1);
    const here = document.referrer.startsWith(location.origin + "/") && history.length > 1;
    if (top?.n || (top && here)) history.back();
    else over.leave(box);
  },
  /** Makes what is open match the step the browser is on. */
  sync(state) {
    const ids = (state?.over ?? []).map((l) => l.id);
    $$("dialog[open]")
      .reverse()
      .forEach((d) => ids.includes(d.id) || d.close());
    ids.forEach((id) => {
      const box = document.getElementById(id);
      if (box && !box.open) over.show(box);
    });
    if (ids.at(-1) === "start") over.draw?.(state);
  },
};
window.over = over;
addEventListener("popstate", (e) => over.sync(e.state));
$$("dialog").forEach((d) => {
  let esc = false;
  d.addEventListener("keydown", (e) => (esc = e.key === "Escape"));
  /* Esc closes. A phone's back gesture arrives here too, and goes one step */
  d.addEventListener("cancel", (e) => {
    if (e.target !== d) return;
    e.preventDefault();
    over[esc ? "leave" : "back"](d);
    esc = false;
  });
  d.addEventListener("click", (e) => {
    const out = e.target.closest("[data-out]")?.dataset.out;
    if (out === "back") over.back(d);
    else if (out || e.target === d) over.leave(d);
  });
});

/* ── a link to a section: the page stays on it while the type and pictures above settle, until you move ── */
const goal = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
if (goal && !goal.matches("dialog")) {
  const settle = new ResizeObserver(() => goal.scrollIntoView({ behavior: "instant" }));
  const done = () => settle.disconnect();
  settle.observe(document.body);
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach((e) =>
    addEventListener(e, done, { once: true, passive: true }),
  );
  addEventListener("load", () => setTimeout(done, 2500));
}

/* ── normal / invert ── */
$$("[data-mode]").forEach((b) =>
  b.addEventListener("click", () => {
    const on = b.dataset.mode === "invert";
    document.documentElement.classList.toggle("invert", on);
    $$("[data-mode]").forEach((x) =>
      x.setAttribute("aria-pressed", String((x.dataset.mode === "invert") === on)),
    );
  }),
);

/* ── the opening: one piece at a time dissolves into the next ── */
const opening = $(".opening");
if (opening) {
  const names = [
    ["", "", ""],
    ["Studio", "Lotus ’26, set branding", "/studio/lotus-26"],
    ["Labs", "eventOS, identity", "/studio/eventos-identity-system"],
    ["Objects", "Eximius ’25, yearbook", "/objects"],
    ["Studio", "XcroTrust, escrow payments", "/studio/xcrotrust"],
    ["Labs", "Living Pages, augmented reality publishing", "/labs/living-pages"],
    ["Studio", "Fayawood, packaging", "/studio/fayawood"],
    ["Studio", "Same House Records, label identity", "/studio/same-house-records"],
    ["Studio", "Kiro, NutriFlux’s mascot", "/studio/nutriflux"],
    ["Studio", "Vytagrid, healthcare branding", "/studio/vytagrid"],
  ];
  const pics = $$(".wall img", opening);
  const now = $("#now");
  const load = (i) => {
    const p = pics[i % pics.length];
    if (!p.getAttribute("src")) p.src = p.dataset.src;
    return p;
  };
  let at = 0;
  let timer;
  const next = () => {
    const to = (at + 1) % pics.length;
    const p = load(to);
    if (document.hidden || !p.complete || !p.naturalWidth) return;
    pics[at].classList.remove("on");
    p.classList.add("on");
    at = to;
    load(to + 1);
    setTimeout(() => {
      const [room, what, href] = names[to];
      $("b", now).textContent = room;
      $("span", now).textContent = what;
      if (href) now.href = `https://dznd.studio${href}`;
    }, 900);
  };
  load(1);
  onView(opening, (seen) => {
    clearInterval(timer);
    if (seen && !still) timer = setInterval(next, 4500);
  });
  // the bar settles onto paper as the headline reaches it, before white letters pass under white letters
  const bar = $(".bar");
  const line = $("h1", opening);
  // on a phone the bar stays at the top of the opening and scrolls away with it
  const stays = matchMedia("(max-width: 48rem)");
  const settle = () =>
    bar.classList.toggle(
      "over",
      stays.matches || line.getBoundingClientRect().top > bar.offsetHeight,
    );
  addEventListener("scroll", settle, { passive: true });
  addEventListener("resize", settle);
  settle();
}

/* ── everything that moves with the scroll ── */
const roads = $$(".scene").map((el) => {
  const svg = $(".road", el);
  return {
    el,
    svg,
    host: svg.parentElement,
    box: svg.getAttribute("viewBox"),
    drawn: svg.innerHTML,
  };
});
const floats = $$(".float img");
const narrow = matchMedia("(max-width: 54rem)");

/* on a narrow screen the road is laid again through the pictures as they stand there */
const STRIPE = 7;
const BEND = 30;
const topIn = (el, host) => {
  let y = 0;
  for (; el && el !== host; el = el.offsetParent) y += el.offsetTop;
  return y;
};
const lay = (r, i) => {
  if (!narrow.matches) {
    if (!r.marks) return;
    r.marks = null;
    r.svg.innerHTML = r.drawn;
    if (r.box) r.svg.setAttribute("viewBox", r.box);
    return;
  }
  const W = r.host.clientWidth;
  const H = r.host.clientHeight;
  const edge = parseFloat(getComputedStyle(r.host).paddingLeft) + STRIPE * 2 + 1;
  const lanes = { l: edge, r: W - edge };
  const items = $$("li", r.host);
  const zones = items.flatMap((li) => {
    const pics = $(".pics", li);
    if (!pics) return [];
    const top = topIn(pics, r.host);
    return [{ top, bottom: top + pics.offsetHeight, side: li.dataset.side }];
  });
  const first = i === 0;
  const last = i === roads.length - 1;
  const { pts, marks } = weave({
    W,
    H,
    L: lanes.l,
    R: lanes.r,
    from: first ? W / 2 : lanes[$$("li", roads[i - 1].host).at(-1).dataset.side],
    side: $("header", r.host).dataset.side,
    zones,
    end: last ? W / 2 : undefined,
    bend: BEND,
  });
  r.marks = marks;
  r.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const stripes = [...r.svg.querySelectorAll("path")].map((x) => x.getAttribute("stroke"));
  r.svg.innerHTML = road(pts, stripes, STRIPE, 24);
};

/* ── how it's handled: one stripe sets out, the rest join it on the way, and the whole road arrives ── */
const walkway = $("#walkway");
const way = walkway && JSON.parse(walkway.dataset.way);
let stripes = [];
let ways = [];
let unit = 1;
const layWay = () => {
  const svg = $(".road", walkway);
  let plan = way;
  unit = svg.clientWidth / 1440;
  let [W, H] = [1440, way.path.at(-1)[1]];
  if (narrow.matches) {
    unit = 1;
    [W, H] = [walkway.clientWidth, walkway.clientHeight];
    const items = $$("li", walkway);
    const edge = parseFloat(getComputedStyle(walkway).paddingLeft) + STRIPE * 2 + 1;
    const lanes = { l: edge, r: W - edge, m: W / 2 };
    const path = [[W / 2, 0]];
    items.forEach((li, i) => {
      const before = i ? topIn(items[i - 1], walkway) + items[i - 1].offsetHeight : 0;
      const y = (before + topIn(li, walkway)) / 2;
      path.push([path.at(-1)[0], y], [lanes[li.dataset.side], y]);
    });
    path.push([W / 2, topIn(items.at(-1), walkway) - 14]);
    plan = { ...way, path, w: STRIPE, R: 24, width: W, slack: 60 };
  }
  const { svg: lines, marks } = gather(plan);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = lines;
  stripes = $$("path", svg);
  ways = marks;
};
const walkOn = (h) => {
  if (!ways.length || still) return;
  const r = walkway.getBoundingClientRect();
  if (r.bottom < -200 || r.top > h + 200) return;
  const down = (h * 0.72 - r.top) / unit;
  stripes.forEach((s, i) => s.style.setProperty("--p", drawnAt(ways[i], down).toFixed(4)));
};
if (walkway) {
  $$("li", walkway).forEach((li) => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        li.classList.add("in");
        io.disconnect();
      },
      { rootMargin: "0px 0px -27% 0px" },
    );
    io.observe(li);
  });
}

const onScroll = () => {
  const h = innerHeight;
  for (const { el, svg, marks } of roads) {
    const r = el.getBoundingClientRect();
    if (r.bottom < -200 || r.top > h + 200) continue;
    const p = still
      ? 1
      : marks
        ? drawnAt(marks, h * 0.74 - r.top)
        : Math.min(1, Math.max(0, (h * 0.92 - r.top) / (r.height * 0.98)));
    svg.style.setProperty("--p", p.toFixed(4));
  }
  if (!still)
    for (const f of floats) {
      const r = f.parentElement.parentElement.getBoundingClientRect();
      if (r.bottom > 0 && r.top < h)
        f.style.setProperty("--t", `${(r.top * Number(f.dataset.k)).toFixed(1)}px`);
    }
  walkOn(h);
};
let queued = false;
addEventListener(
  "scroll",
  () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      onScroll();
    });
  },
  { passive: true },
);
addEventListener("resize", onScroll);
const relay = new ResizeObserver(() => {
  roads.forEach(lay);
  if (walkway) layWay();
  onScroll();
});
roads.forEach((r) => relay.observe(r.host));
if (walkway) relay.observe(walkway);
narrow.addEventListener("change", () => {
  roads.forEach(lay);
  if (walkway) layWay();
  onScroll();
});
onScroll();
// a stage has no height of its own on a laptop (its parts are placed on the road), so its words are watched
$$(".scene li").forEach((li) => {
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (!e.isIntersecting) return;
        li.classList.add("in");
        io.disconnect();
      }),
    { rootMargin: "0px 0px -6% 0px" },
  );
  $$(".pic, .cap", li).forEach((x) => io.observe(x));
});

/* ── start a project: one question at a time, and the box's label fills in with the answers ── */
const startBox = $("#start");
const briefForm = $("#brief");
const steps = $$("[data-step]", briefForm);
const KEEP = "dznd:start";
const f = briefForm.elements;
const all = (name) => $$(`[name="${name}"]:checked`, briefForm);
const say = (i) => i.nextElementSibling.textContent;
const said = (name) => all(name).map(say).join(", ");
const text = (name) => f[name].value.trim();
let step = 0;
let touched = false;

const label = () => {
  const tag = {
    name: text("projectName"),
    what: said("disciplineIds"),
    when: [
      [said("scale"), f.express.checked ? "urgent" : ""],
      [said("timeline"), said("budget")],
    ]
      .map((l) => l.filter(Boolean).join(", "))
      .filter(Boolean)
      .join("\n"),
    who: [text("name"), text("phone")].filter(Boolean).join(", "),
  };
  Object.entries(tag).forEach(([k, v]) => ($(`[data-tag="${k}"]`).textContent = v));
  $(".tag").classList.toggle("on", Object.values(tag).some(Boolean));
  /* only the pieces of what was picked */
  const picked = all("disciplineIds").map((i) => i.value);
  const lists = $$("#pieces fieldset");
  lists.forEach((l) => {
    l.hidden = !picked.includes(l.dataset.for);
    if (l.hidden) $$("input", l).forEach((i) => (i.checked = false));
  });
  $("#pieces").hidden = lists.every((l) => l.hidden);
};

/* what stops a step, and the field to fix */
const missing = {
  what: () =>
    !all("disciplineIds").length && ["Pick at least one, or Not sure yet.", "disciplineIds"],
  project: () =>
    (!text("projectName") && ["Give the project or your company a name.", "projectName"]) ||
    (!text("goal") && ["Say what it should do for you. One line is enough.", "goal"]),
  size: () => !all("scale").length && ["Pick the closest size.", "scale"],
  when: () =>
    (!all("timeline").length && ["Pick when you need it.", "timeline"]) ||
    (!all("budget").length && ["Pick a range, or Let’s talk about it.", "budget"]),
  reach: () =>
    (!text("name") && ["Add your name.", "name"]) ||
    (!/^[+()\d\s-]{7,}$/.test(text("phone")) && ["Add a phone number we can call.", "phone"]) ||
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text("email")) && ["Check the email address.", "email"]),
};
const clear = () => {
  $("#start-err").textContent = "";
  $$("[aria-invalid]", briefForm).forEach((i) => i.removeAttribute("aria-invalid"));
};
const go = (to) => {
  clear();
  briefForm.classList.toggle("back", to < step);
  step = to;
  const at = steps[to].dataset.step;
  steps.forEach((s, i) => (s.hidden = i !== to));
  startBox.classList.toggle("sent", at === "sent");
  $("#start-back").hidden = at === "sent";
  $("#start-next").textContent = at === "reach" ? "Send to DZND" : "Continue";
  const h = $("h2", steps[to]);
  h.id ||= `start-${at}`;
  startBox.setAttribute("aria-labelledby", h.id);
  steps[to].scrollTop = 0;
  h.focus({ preventScroll: true });
};
const keep = () => {
  try {
    sessionStorage.setItem(KEEP, JSON.stringify([...new FormData(briefForm)]));
  } catch {
    /* kept only while this page is open */
  }
};
const restart = () => {
  briefForm.reset();
  touched = false;
  label();
  keep();
  go(0);
};
const written = () =>
  [
    ["Project", text("projectName")],
    ["What it should do", text("goal")],
    ["Anything else", text("details")],
    ["Needs", said("disciplineIds")],
    [
      "Pieces",
      all("services")
        .map((i) => `${i.dataset.group}: ${i.value}`)
        .join(", "),
    ],
    ["Size", said("scale")],
    ["Around it", said("capabilities")],
    ["When", said("timeline") + (f.express.checked ? ", urgent" : "")],
    ["Budget", said("budget")],
    ["Name", text("name")],
    ["Company", text("company")],
    ["Phone", text("phone")],
    ["Email", text("email")],
  ]
    .filter(([, v]) => v)
    .map((l) => l.join(": "))
    .join("\n");

briefForm.addEventListener("input", (e) => {
  touched = true;
  const { name, value, checked } = e.target;
  /* "Not sure yet" stands alone */
  if (name === "disciplineIds" && checked)
    all(name).forEach((i) => {
      if ((i.value === "multiple-not-sure") !== (value === "multiple-not-sure")) i.checked = false;
    });
  clear();
  label();
  keep();
});
briefForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const stop = missing[steps[step].dataset.step]?.();
  if (stop) {
    const field = $(`[name="${stop[1]}"]`, briefForm);
    $("#start-err").textContent = stop[0];
    field.setAttribute("aria-invalid", "true");
    return field.focus();
  }
  /* the preview has nowhere to send to: the live page posts these same answers to /api/inquiries/submit here */
  if (steps[step].dataset.step === "reach") $("#sent-to").textContent = text("phone");
  over.on({ step: step + 1 });
  go(step + 1);
});
/* Back: the question before, then wherever the box was opened from */
$("#start-back").addEventListener("click", () => {
  if (!step || history.state?.inside) return over.back(startBox);
  history.replaceState({ ...history.state, step: step - 1 }, "");
  go(step - 1);
});
over.draw = ({ step: to = 0 }) => {
  /* what was sent isn't asked again */
  if (startBox.matches(".sent")) over.leave(startBox);
  else if (to !== step) go(to);
};
$("#start-close").addEventListener("click", () => over.leave(startBox));
$("#start-done").addEventListener("click", () => over.leave(startBox));
$("#start-copy").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  try {
    await navigator.clipboard.writeText(written());
    b.textContent = "Copied";
  } catch {
    b.textContent = "Your browser blocked the copy";
  }
  setTimeout(() => (b.textContent = "Copy your brief"), 2000);
});
startBox.addEventListener("close", () => startBox.matches(".sent") && restart());
try {
  JSON.parse(sessionStorage.getItem(KEEP) ?? "[]").forEach(([name, value]) => {
    touched = true;
    const i = $$(`[name="${name}"]`, briefForm);
    const box = i.find((x) => x.value === value && x.type !== "text");
    if (box && /radio|checkbox/.test(box.type)) box.checked = true;
    else if (i[0] && !/radio|checkbox/.test(i[0].type)) i[0].value = value;
  });
} catch {
  /* a fresh start */
}
label();
$$("[data-start]").forEach((b) =>
  b.addEventListener("click", () => {
    const pick = $$("[name=disciplineIds]", briefForm);
    /* from a card: that service is already ticked, and anything you have answered stays */
    if (b.dataset.start || !touched)
      pick.forEach((i) => {
        const keeps = touched && i.checked && i.value !== "multiple-not-sure";
        i.checked = i.value === b.dataset.start || keeps;
      });
    label();
    const from = b.dataset.start ? 0 : step;
    over.open(startBox, { step: from });
    go(from);
  }),
);
/* ── the room at the end: the lights come on as you reach it ── */
$$(".door").forEach((door) => {
  if (still) return door.classList.add("lit");
  onView(door, (here) => here && door.classList.add("lit"), { rootMargin: "0px 0px -45% 0px" });
});

/* ── campaigns: a new class, a whole new set. It moves on by itself until you choose one ── */
const kit = $("#kit");
if (kit) {
  const sets = $$(".sets button", kit);
  let timer;
  const wear = (id) => {
    if ($(".sets [aria-pressed='true']", kit).dataset.class === id) return;
    kit.classList.add("moving");
    $$("figure", kit).forEach((f) => {
      f.classList.toggle("was", f.classList.contains("on"));
      f.classList.toggle("on", f.dataset.class === id);
    });
    sets.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.class === id)));
    kit.dispatchEvent(new Event("wear"));
    swap();
  };
  /* a class with two hoodies shows one, then the other */
  let swapping;
  const swap = () => {
    clearInterval(swapping);
    const two = $("figure.on img + img", kit)?.closest("figure");
    $$("figure.over", kit).forEach((f) => f.classList.remove("over"));
    if (two && !still) swapping = setInterval(() => two.classList.toggle("over"), 6000);
  };
  const turn = () => {
    const at = sets.findIndex((b) => b.getAttribute("aria-pressed") === "true");
    wear(sets[(at + 1) % sets.length].dataset.class);
    wait();
  };
  /* Lotus stays until its book has gone round */
  const wait = () => {
    const lotus = $(".sets [aria-pressed='true']", kit).dataset.class === "lotus";
    timer = setTimeout(turn, lotus ? 12000 : 3800);
  };
  const choose = () => {
    chosen = true;
    clearTimeout(timer);
  };
  let chosen = still;
  onView(
    $(".kit-pics", kit),
    (seen) => {
      clearTimeout(timer);
      if (seen) $$("img", kit).forEach((i) => (i.loading = "eager"));
      if (seen && !chosen) wait();
    },
    { threshold: 0.35 },
  );
  sets.forEach((b) =>
    b.addEventListener("click", () => {
      choose();
      wear(b.dataset.class);
    }),
  );
  $("#tome", kit)?.addEventListener("pointerdown", choose);
}

/* ── services: a card plays through its works, a tap opens them ── */
$$(".svc").forEach((card) => {
  const win = $(".win", card);
  const items = $$("img, em, video", win);
  let at = 0;
  let timer;
  const show = (i) => {
    items[at].classList.remove("on");
    items[at].pause?.();
    at = i;
    items[at].classList.add("on");
    if (items[at].dataset.n) win.dataset.now = items[at].dataset.n;
  };
  items[0].classList.add("on");
  /* a clip gets longer than a picture, so you see it move */
  const wait = () => {
    const stay = items[at].matches("video") ? 2600 : 780;
    timer = setTimeout(() => {
      const next = (at + 1) % items.length;
      if (items[next].tagName !== "IMG" || items[next].complete) {
        show(next);
        if (!still) items[next].play?.().catch(() => {});
      }
      wait();
    }, stay);
  };
  const play = () => {
    items.forEach((i) => {
      if (i.dataset.src && !i.getAttribute("src")) i.src = i.dataset.src;
      if (i.dataset.film && !i.src) [i.poster, i.src] = [i.dataset.poster, i.dataset.film];
    });
    if (items.length < 2) return;
    win.classList.add("moving");
    if (items[0].dataset.n) win.dataset.now = items[at].dataset.n;
    clearTimeout(timer);
    wait();
  };
  const rest = () => {
    clearTimeout(timer);
    win.classList.remove("moving");
    show(0);
  };
  card.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && play());
  card.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && rest());
  card.addEventListener("focus", () => card.matches(":focus-visible") && play());
  card.addEventListener("blur", rest);
  // with no mouse, the cards in the middle of the screen play by themselves
  if (matchMedia("(hover: none)").matches && !still)
    onView(card, (seen) => (seen ? play() : rest()), { rootMargin: "-30% 0px -30% 0px" });
  card.addEventListener("click", () => open(card.dataset.s));
});
function open(id) {
  over.open($(`#svc-${id}`));
}
/* a clip plays only while you can see it, and stays on its first frame where motion is turned down */
$$(".works .film").forEach((v) =>
  onView(v, (seen) => {
    if (!seen || still) return v.pause();
    v.src ||= v.dataset.film;
    v.play().catch(() => {});
  }),
);
if (history.state?.over) over.sync(history.state);
else if (location.hash.startsWith("#svc-") && $(location.hash)?.matches("dialog")) {
  $("#services").scrollIntoView();
  history.replaceState({ over: [{ id: location.hash.slice(1), n: 0 }] }, "");
  over.sync(history.state);
}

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

/* they walk across the ground of whichever game is on */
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
  // one pace and one gap for everyone, so nobody catches up with the one in front
  const people = cast.map((id) => ({ id, jump: 0 }));
  const PACE = 30;
  let walked = 90;
  const span = () => Math.max(w + 128, people.length * 128);
  const placeOf = (i) => ((walked + (i * span()) / people.length) % span()) - 64;
  const draw = (t) => {
    ctx.clearRect(0, 0, w, H);
    people.forEach((p, i) => {
      const x = Math.round(placeOf(i));
      const lift = p.jump ? Math.round(Math.sin(p.jump * Math.PI) * 16) : 0;
      sprite(ctx, p.id, still ? 0 : 2 + (Math.floor(t / 190 + i) % 2), x, H - 64 - lift, px);
    });
  };
  let raf;
  let last = 0;
  const tick = (t) => {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    walked += PACE * dt;
    for (const p of people) if (p.jump) p.jump = p.jump + dt * 2.6 >= 1 ? 0 : p.jump + dt * 2.6;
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
      people.forEach((p, i) => {
        const x = placeOf(i);
        if (at > x && at < x + 64 && !p.jump) p.jump = 0.01;
      });
    });
  }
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
  const bg = inks.getPropertyValue("--lcd-bg").trim() || "oklch(0.82 0.075 110)";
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
      crate(Math.round(b.x), Math.round(FLOOR - (i + 1) * BOX + view), Math.round(b.w)),
    );
    falls.forEach((b) => crate(Math.round(b.x), Math.round(b.y), Math.max(4, Math.round(b.w))));
    if (mode !== "over") {
      const y = move.falling ? move.y : 46;
      crate(Math.round(move.x), Math.round(y), Math.round(move.w));
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, 34);
    pixelText(ctx, "SCORE", 10, 10, 1, ink);
    pixelText(ctx, String(score).padStart(6, "0"), 10, 18, 2, ink);
    pixelText(ctx, "HIGH", W - 10 - textWidth("000000", 2), 10, 1, ink);
    pixelText(ctx, String(best).padStart(6, "0"), W - 10 - textWidth("000000", 2), 18, 2, ink);
    const say =
      mode === "ready" ? "TAP TO BEGIN" : mode === "over" ? "ONE MORE" : note > 0 ? "PERFECT" : "";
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
    view += (Math.max(0, (stack.length - 6) * BOX) - view) * Math.min(1, dt * 5);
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

/* ── DZND PLAY: the shelf changes what is on the screen ── */
const shelf = $$(".shelf button");
shelf.forEach((b) =>
  b.addEventListener("click", () => {
    shelf.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $("#play").dataset.g = b.dataset.g;
    $$(".tell [data-g], .cab [data-g]").forEach((x) => (x.hidden = x.dataset.g !== b.dataset.g));
  }),
);

/* ── Living Pages: the phone goes where the pointer goes, and sees the page move ── */
const spread = $("#spread");
if (spread) {
  const lens = $("#lens");
  const film = $("video", lens);
  let x = 0;
  let y = 0;
  let tx = 0;
  let ty = 0;
  let raf;
  let touched = false;
  const home = () => {
    const w = spread.clientWidth;
    tx = w * 0.75 - lens.offsetWidth / 2;
    ty = spread.clientHeight * 0.5 - lens.offsetHeight / 2;
  };
  const step = (t) => {
    if (!touched && !still) {
      home();
      tx += Math.sin(t / 1700) * spread.clientWidth * 0.05;
      ty += Math.cos(t / 2300) * spread.clientHeight * 0.04;
    }
    x += (tx - x) * 0.16;
    y += (ty - y) * 0.16;
    spread.style.setProperty("--lx", `${x.toFixed(1)}px`);
    spread.style.setProperty("--ly", `${y.toFixed(1)}px`);
    raf = requestAnimationFrame(step);
  };
  spread.addEventListener("pointermove", (e) => {
    touched = true;
    const r = spread.getBoundingClientRect();
    tx = e.clientX - r.left - lens.offsetWidth / 2;
    ty = e.clientY - r.top - lens.offsetHeight / 2;
  });
  spread.addEventListener("pointerleave", () => (touched = false));
  onView(spread, (seen) => {
    cancelAnimationFrame(raf);
    if (!seen) return film.pause();
    home();
    if (!x) [x, y] = [tx, ty];
    raf = requestAnimationFrame(step);
    film.play().catch(() => {});
  });
}

/* ── eventOS: four tickets come to the door ── */
const scan = $("#scan");
if (scan) {
  const box = $("#scanner");
  const shots = $$("img", box);
  let at = 0;
  scan.addEventListener("click", () => {
    box.classList.remove("run");
    void box.offsetWidth;
    box.classList.add("run");
    setTimeout(
      () => {
        shots[at].hidden = true;
        at = (at + 1) % shots.length;
        shots[at].hidden = false;
        box.classList.remove("run");
      },
      still ? 0 : 640,
    );
  });
}

/* ── Labs: PLAY's people, close up, in the middle panel ── */
const crowd = $("#crowd");
if (crowd) {
  const ctx = crowd.getContext("2d");
  let n = 0;
  const draw = () => {
    const w = (crowd.width = crowd.clientWidth);
    const h = (crowd.height = crowd.clientHeight);
    ctx.imageSmoothingEnabled = false;
    // night over the city, in whole pixels
    const u = Math.max(4, Math.round(Math.min(w, h) / 150));
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = i % 7 ? "#4a4a66" : "#ffd21f";
      ctx.fillRect(
        ((i * 7919) % w) | 0,
        (((i * 5303) % (h * 0.6)) | 0) + ((n + i) % 40 === 0 ? u : 0),
        u,
        u,
      );
    }
    const phone = w < 700;
    const cx = w / 2;
    const big = Math.floor((phone ? w * 0.5 : Math.min(w * 0.24, h * 0.46)) / 16);
    const base = phone ? h * 0.62 : h * 0.66;
    const beat = (k) => (Math.floor(n / 3 + k) % 2 ? 0 : -u);
    const small = Math.max(3, Math.floor(big * 0.62));
    const at = (id, x, y, px, k) =>
      sprite(
        ctx,
        id,
        (n + k * 5) % 17 === 16 ? 1 : 0,
        Math.round(x - px * 8),
        Math.round(y - px * 16 + beat(k)),
        px,
      );
    const off = phone ? 0.27 : 0.1;
    at("olopa", cx - w * off + (phone ? 0 : h * 0.02), base - big * 3, small, 1);
    at("pepe", cx + w * off + (phone ? 0 : h * 0.03), base - big * 3, small, 2);
    at("obtainer", cx - w * off * 0.55, base - big * 7.5, small, 4);
    at("omog", cx + w * off * 0.6, base - big * 7.5, small, 3);
    at("ada", cx, base, big, 0);
  };
  let timer;
  onView(crowd, (seen) => {
    clearInterval(timer);
    draw();
    if (seen && !still) timer = setInterval(() => (n++, draw()), 150);
  });
  new ResizeObserver(draw).observe(crowd);
  // the panel under the pointer opens a little
  const tri = $(".tri");
  if (matchMedia("(hover: hover)").matches)
    $$(".t3", tri).forEach((p, i) => {
      const [m1, m2] = [
        ["39%", "69%"],
        ["30%", "70%"],
        ["31%", "61%"],
      ][i];
      p.addEventListener("pointerenter", () => {
        tri.style.setProperty("--m1", m1);
        tri.style.setProperty("--m2", m2);
      });
      tri.addEventListener("pointerleave", () => {
        tri.style.removeProperty("--m1");
        tri.style.removeProperty("--m2");
      });
    });
}

/* ── Labs, laid out like Studio: the held picture changes hands as each sheet reaches the middle ── */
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
    const pic = new Image();
    pic.src = li.dataset.img;
    pic.alt = "";
    el.append(pic, document.createElement("i"));
    plane.append(el);
    while (plane.children.length > 2) plane.firstElementChild.remove();
    $("#plane-name").textContent = `( ${li.dataset.name} )`;
    shown = i;
  };
  show(0);
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => e.isIntersecting && show(sheets.indexOf(e.target))),
    { rootMargin: "-50% 0px -50% 0px" },
  );
  sheets.forEach((s) => io.observe(s));
}

/* ── Free tools: DZND Check's eye goes over a website, then a design, one thing at a time ── */
const looking = $(".looking");
if (looking) {
  const figures = $$("figure", looking);
  const stops = figures.flatMap((f) => JSON.parse(f.dataset.spots).map((spot) => ({ f, spot })));
  let at = 0;
  let timer;
  const look = () => {
    const { f, spot } = stops[at % stops.length];
    const [what, x, y, w, h] = spot;
    const eye = $(".eye", f);
    figures.forEach((o) => o.classList.toggle("on", o === f));
    Object.assign(eye.style, { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` });
    $("b", eye).textContent = what;
  };
  look();
  onView(looking, (seen) => {
    clearInterval(timer);
    if (seen && !still) timer = setInterval(() => (at++, look()), 2400);
  });
}

/* ── Free tools: PLAY's one line is typed, and the games open on the site it was pasted into ── */
const paste = $(".paste");
if (paste) {
  const code = $("code", paste);
  const { line } = code.dataset;
  const shots = $$("img", paste);
  const show = (i) => shots.forEach((s, k) => s.classList.toggle("on", k === i));
  let timer;
  let typed = 0;
  let shot = -1;
  const step = () => {
    if (typed < line.length) {
      code.textContent = line.slice(0, ++typed);
      timer = setTimeout(step, typed < line.length ? 34 : 500);
    } else if (++shot < shots.length) {
      show(shot);
      timer = setTimeout(step, 2600);
    } else {
      typed = 0;
      shot = -1;
      show(-1);
      timer = setTimeout(step, 700);
    }
  };
  if (still) {
    code.textContent = line;
    show(0);
  } else
    onView(paste, (seen) => {
      clearTimeout(timer);
      if (seen) step();
    });
}

/* ── Free tools: a ticket is pressed on your own site, sold, and let in at the door ── */
const selling = $(".selling");
if (selling) {
  const acts = ["pressed", "sold", "in"];
  if (still) selling.classList.add(...acts);
  else
    onView(
      selling,
      (seen) => {
        if (!seen || selling.matches(".pressed")) return;
        acts.forEach((a, i) => setTimeout(() => selling.classList.add(a), 500 + i * 700));
      },
      { threshold: 0.25 },
    );
}

/* ── DZND Check's first screen: it isn't open yet, so it says so and sends nothing ── */
const checkForm = $("#check");
if (checkForm) {
  const msg = $("#check-msg");
  const url = $("#check-url");
  const file = $("#check-file");
  const mode = () => checkForm.elements.mode.value;
  const turn = () => {
    $$("[data-mode-is]").forEach((x) => (x.hidden = x.dataset.modeIs !== mode()));
    msg.textContent = "";
  };
  $$("[name=mode]", checkForm).forEach((r) => {
    if (location.hash === "#design") r.checked = r.value === "design";
    r.addEventListener("change", turn);
  });
  turn();
  file.addEventListener("change", () => {
    $("#check-name").textContent = file.files[0]?.name ?? "Choose an image";
    msg.textContent = "";
  });
  checkForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const site = mode() === "site";
    const empty = site ? !url.value.trim() : !file.files.length;
    msg.textContent = empty
      ? site
        ? "Enter your website’s address."
        : "Choose an image of your design."
      : "DZND Check isn’t open yet. Nothing was sent.";
  });
}

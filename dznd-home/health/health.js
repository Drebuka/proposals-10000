(() => {
  /* A small working model of the records system: three sites holding one log, a clinic, a patient's phone.
   Time is simulated in milliseconds and every run is repeatable from its seed. */
  const rng = (s) => () => (
    (s = (s + 0x6d2b79f5) | 0),
    ((t) => (
      (t = Math.imul(t ^ (t >>> 15), t | 1)),
      (t ^= t + Math.imul(t ^ (t >>> 7), t | 61)),
      ((t ^ (t >>> 14)) >>> 0) / 4294967296
    ))(s)
  );
  const SITES = ["Kano", "Abuja", "Lagos"];
  /* One-way network times, assumed: fibre distance plus equipment. The clinic is in Abuja. */
  const LINK = {
    "Abuja-Lagos": 9,
    "Abuja-Kano": 7,
    "Kano-Lagos": 15,
    "clinic-Abuja": 4,
    "clinic-Lagos": 13,
    "clinic-Kano": 11,
  };
  const WORK = { gateway: 2, identity: 3, consent: 4, records: 14, disk: 3, screen: 6, card: 1800 };
  const HEARTBEAT = 50,
    ELECT = [300, 600],
    TRY = 700,
    STALE = 1500;
  /* cut: what to cut at one moment. changes: [{ t, what, on }], cuts and mends at any moment. sites: which sites exist. */
  function run({
    seed = 1,
    cut = [],
    at = 60,
    changes = null,
    sites = SITES,
    load = 25,
    until = 9000,
    after = 400,
    askAt = 0,
    order = ["Abuja", "Lagos", "Kano"],
    trace = false,
    start = 41,
  } = {}) {
    const need = Math.floor(sites.length / 2) + 1;
    const R = rng(seed),
      q = [];
    let now = 0,
      n = 0;
    const ev = [];
    const push = (d, f) => {
      q.push({ t: now + d, n: n++, f });
    };
    const say = (site, part, what, x = {}) =>
      trace && ev.push({ t: +now.toFixed(1), site, part, what, ...x });
    const dead = new Set(),
      gone = new Set();
    const key = (a, b) =>
      [a, b].sort((x, y) => (x === "clinic" ? -1 : y === "clinic" ? 1 : x < y ? -1 : 1)).join("-");
    const lat = (a, b) => (a === b ? 0.3 : LINK[key(a, b)] * (1 + 0.25 * R()));
    const mail = [];
    const send = (a, b, f, kind = "log") => {
      if (dead.has(a) || gone.has(key(a, b))) {
        lat(a, b);
        return;
      }
      const d = lat(a, b),
        m = { a, b, kind, t: now, u: now + d, ok: false };
      if (trace && a !== b) mail.push(m);
      push(d, () => {
        if (!dead.has(b) && !gone.has(key(a, b))) {
          m.ok = true;
          f();
        }
      });
    };
    const base = Array.from({ length: start }, (_, i) => ({ term: 7, id: "w" + i }));
    const node = Object.fromEntries(
      sites.map((s) => [
        s,
        {
          s,
          term: 7,
          vote: null,
          role: s === "Abuja" ? "leader" : "follower",
          leader: "Abuja",
          log: base.slice(),
          commit: start,
          next: {},
          match: {},
          wait: [],
          beat: 0,
          hist: [[0, start, start]],
        },
      ]),
    );
    const committed = new Map(base.map((e, i) => [i, e.id]));
    let broken = null;
    const timeout = () => ELECT[0] + R() * (ELECT[1] - ELECT[0]);
    const arm = (x) => {
      const b = ++x.beat;
      push(timeout(), () => {
        if (b === x.beat && !dead.has(x.s) && x.role !== "leader") stand(x);
      });
    };
    const stand = (x) => {
      x.term++;
      x.role = "candidate";
      x.vote = x.s;
      x.leader = null;
      let got = 1;
      const T = x.term;
      say(x.s, "log", "stands for leader", { term: T });
      arm(x);
      if (got >= need) return lead(x);
      for (const o of sites)
        if (o !== x.s)
          send(
            x.s,
            o,
            () => {
              const y = node[o];
              if (T > y.term) {
                y.term = T;
                y.vote = null;
                y.role = "follower";
              }
              const l = x.log,
                m = y.log,
                ok =
                  T === y.term &&
                  (y.vote === null || y.vote === x.s) &&
                  (l.at(-1).term > m.at(-1).term ||
                    (l.at(-1).term === m.at(-1).term && l.length >= m.length));
              if (ok) {
                y.vote = x.s;
                arm(y);
                send(
                  o,
                  x.s,
                  () => {
                    if (x.role === "candidate" && x.term === T && ++got === need) lead(x);
                  },
                  "vote",
                );
              }
            },
            "stand",
          );
    };
    const lead = (x) => {
      x.role = "leader";
      x.leader = x.s;
      for (const o of sites) {
        x.next[o] = x.log.length;
        x.match[o] = 0;
      }
      say(x.s, "log", "leads", { term: x.term });
      x.log.push({ term: x.term, id: "lead" + x.term });
      beat(x);
    };
    const settle = (x) => {
      for (let i = x.log.length; i > x.commit; i--)
        if (
          x.log[i - 1].term === x.term &&
          1 + sites.filter((o) => o !== x.s && x.match[o] >= i).length >= need
        ) {
          for (let k = x.commit; k < i; k++) {
            const w = committed.get(k);
            if (w !== undefined && w !== x.log[k].id) broken = `entry ${k} changed`;
            committed.set(k, x.log[k].id);
          }
          x.commit = i;
          const go = x.wait.filter((w) => w.i <= i);
          x.wait = x.wait.filter((w) => w.i > i);
          go.forEach((w) => w.f(w.i));
          break;
        }
    };
    const ship = (x, o) => {
      const T = x.term,
        from = x.next[o],
        es = x.log.slice(from),
        prev = x.log[from - 1],
        c = x.commit;
      send(
        x.s,
        o,
        () => {
          const y = node[o];
          if (T < y.term) {
            send(o, x.s, () => {
              if (y.term > x.term) {
                x.term = y.term;
                x.role = "follower";
                x.vote = null;
                arm(x);
              }
            });
            return;
          }
          y.term = T;
          if (y.role !== "follower") y.role = "follower";
          y.leader = x.s;
          arm(y);
          const ok = y.log[from - 1]?.term === prev.term;
          if (ok) {
            es.forEach((e, k) => {
              const i = from + k;
              if (y.log[i]?.term !== e.term) {
                y.log.length = i;
                y.log.push(e);
              }
            });
            y.commit = Math.max(y.commit, Math.min(c, from + es.length));
          }
          push(es.length ? WORK.disk : 0, () =>
            send(
              o,
              x.s,
              () => {
                if (x.role !== "leader" || x.term !== T) return;
                if (ok) {
                  x.match[o] = Math.max(x.match[o] ?? 0, from + es.length);
                  x.next[o] = Math.max(x.next[o], x.match[o]);
                  settle(x);
                } else {
                  x.next[o] = Math.max(1, from - 1);
                  ship(x, o);
                }
              },
              es.length ? "ack" : "beat",
            ),
          );
        },
        es.length ? "log" : "beat",
      );
    };
    const beat = (x) => {
      if (x.role !== "leader" || dead.has(x.s)) return;
      const T = x.term;
      for (const o of sites) if (o !== x.s) ship(x, o);
      push(HEARTBEAT, () => x.term === T && beat(x));
    };
    const append = (x, id, f) => {
      x.log.push({ term: x.term, id });
      const i = x.log.length;
      x.wait.push({ i, f });
      push(WORK.disk, () => {
        if (dead.has(x.s) || x.role !== "leader") return;
        if (need === 1) settle(x);
        for (const o of sites) if (o !== x.s) ship(x, o);
      });
    };
    for (const s of sites) {
      node[s].next = Object.fromEntries(sites.map((o) => [o, start]));
      node[s].match = Object.fromEntries(sites.map((o) => [o, 0]));
      arm(node[s]);
    }
    beat(node.Abuja);
    /* Other clinics' visits keep arriving. */
    let w = start;
    const others = () => {
      push((1000 / load) * (0.5 + R()), () => {
        const x = sites.map((s) => node[s]).find((y) => y.role === "leader" && !dead.has(y.s));
        if (x) append(x, "w" + w++, () => {});
        others();
      });
    };
    others();
    /* Cuts and mends. A mended site keeps what it had saved, and catches up. */
    const change = (c, on) => {
      if (sites.includes(c)) {
        if (!on) dead.add(c);
        else if (dead.delete(c)) {
          const x = node[c];
          x.role = need === 1 ? "leader" : "follower";
          x.leader = need === 1 ? c : null;
          x.wait = [];
          x.log.length = Math.max(x.commit, Math.min(x.log.length, x.commit + 1));
          if (need === 1) beat(x);
          else arm(x);
        }
      } else if (c === "internet")
        for (const s of sites) gone[on ? "delete" : "add"](key("clinic", s));
      else gone[on ? "delete" : "add"](c);
      say(sites.includes(c) ? c : "clinic", "site", on ? "mended" : "cut", { thing: c });
    };
    for (const c of changes ?? cut.map((what) => ({ t: at, what, on: false })))
      push(c.t, () => change(c.what, c.on));
    /* The doctor asks, with Halima's yes already given. */
    const out = { how: null, t: null, by: null };
    let tries = 0;
    const done = (how, by, x = {}) => {
      if (out.t !== null) return;
      push(WORK.screen, () => {
        if (out.t === null) {
          Object.assign(out, { how, by, t: +now.toFixed(1), ...x });
          say("clinic", "screen", how, x);
        }
      });
    };
    const audited = new Set();
    const ask = (s) => {
      tries++;
      const me = tries;
      say("clinic", "screen", "asks " + s);
      send("clinic", s, () => step(s, me), "ask");
      push(TRY, () => {
        if (out.t !== null || me !== tries) return;
        say("clinic", "screen", "no answer from " + s);
        const nx = sites.length > 1 ? order[me] : me < 2 && "Abuja";
        if (nx) ask(nx);
        else card();
      });
    };
    const alive = (s, f) => () => {
      if (!dead.has(s)) f();
    };
    const step = (s) => {
      const x = node[s],
        parts = ["gateway", "identity", "consent", "records"];
      const next = (i) => {
        if (i === parts.length) return keep();
        say(s, parts[i], "in");
        push(
          WORK[parts[i]],
          alive(s, () => next(i + 1)),
        );
      };
      /* The look is written to the log on two sites before the record is let go. Safe to repeat. */
      const keep = () => {
        say(s, "log", "in");
        const since = now;
        let kept = false;
        const write = () => {
          if (dead.has(s) || out.t !== null || kept) return;
          if (now - since > STALE) {
            say(s, "log", "one site left, so the last saved copy");
            return send(s, "clinic", () => done("last saved copy", s), "answer");
          }
          const L = x.role === "leader" ? x.s : x.leader;
          if (!L || dead.has(L)) return push(20, write);
          const go = () =>
            append(node[L], "look", (i) => {
              audited.add(i);
              say(L, "log", "on two sites", { entry: i, term: node[L].term });
              const back = () => {
                if (kept) return;
                kept = true;
                send(
                  s,
                  "clinic",
                  () => {
                    if (!audited.has(i)) broken = "released before it was logged";
                    done("record", s, { entry: i, term: node[L].term });
                  },
                  "answer",
                );
              };
              if (L === s) back();
              else send(L, s, back, "yes");
            });
          if (L === s) go();
          else send(s, L, () => node[L].role === "leader" && go(), "note");
          push(250, write);
        };
        write();
      };
      next(0);
    };
    const card = () => {
      if (sites.length === 1) {
        done("no record", "clinic");
        return;
      }
      if (gone.has("phone")) {
        say("clinic", "screen", "nothing reached");
        done("not known: penicillin held until she is asked", "clinic");
        return;
      }
      say("clinic", "screen", "reads her phone's signed copy");
      push(WORK.card * (0.8 + 0.4 * R()), () => done("signed copy on her phone", "phone"));
    };
    push(askAt, () => ask(order[0]));
    while (q.length) {
      let b = 0;
      for (let i = 1; i < q.length; i++)
        if (q[i].t < q[b].t || (q[i].t === q[b].t && q[i].n < q[b].n)) b = i;
      const e = q.splice(b, 1)[0];
      if (e.t > until) break;
      now = e.t;
      e.f();
      if (trace)
        for (const x of Object.values(node)) {
          const h = x.hist.at(-1);
          if (h[1] !== x.log.length || h[2] !== x.commit)
            x.hist.push([now, x.log.length, x.commit]);
        }
      if (broken) break;
      if (out.t !== null && now > out.t + after) break;
    }
    return {
      ...out,
      broken,
      ev,
      mail,
      logs: Object.fromEntries(
        sites.map((s) => [
          s,
          {
            hist: node[s].hist,
            n: node[s].log.length,
            commit: node[s].commit,
            term: node[s].term,
            role: dead.has(s) ? "cut" : node[s].role,
          },
        ]),
      ),
    };
  }
  /* National Health Records: a working model you can cut. Plain script, no libraries. */
  const HERE = (document.currentScript?.src ?? location.href).replace(/[^/]*$/, "");
  /* The picture is an orthographic view, so one site's picture serves all three and any point in the machine has one place on screen. */
  const GEO = {
    at: {
      ready: [-1.1536, -10.0893, 36.3214, 11.8393],
      clinic: [-6.3393, -5.875, 12.375, 8.7321],
      lit: [-1.1536, -10.0893, 36.3214, 11.8393],
      cut: [-1.3857, -10.0893, 36.625, 12.6429],
      old: [18.5, -10.7607, 15.5, 8.5357],
      new: [18.5, -10.7607, 15.5, 9.1964],
      dark: [18.5, -10.7607, 15.5, 9.7679],
      look: [24.4, -9.7964, 3.1964, 6.1607],
    },
    pts: {
      screen_o: [-4.83, -3.559],
      screen_x: [1.1063, -5.7394],
      screen_y: [-4.2531, 0.5161],
      phone_o: [2.4399, -3.8012],
      phone_x: [4.0088, -4.3775],
      phone_y: [3.0617, -0.2945],
    },
  };
  const P = (x, y, z = 0) => [
    x * 0.92718 - y * 0.37461,
    -(x * 0.22019 + y * 0.54498 + z * 0.80902),
  ];
  const Y = { Lagos: 0, Abuja: 8.4, Kano: 16.8 };
  const [CX, CY, PY, LEN, XE, ZF] = [-10.2, -2.2, 2.35, 36, 38.4, 0.1];
  const [LOG, PITCH, TALL, FLOOR] = [20.5, 0.232, 2.15, 0.92];
  const GREEN = "#00804a",
    RED = "#d3261a",
    INK = "#0d1512",
    LINE = "#c3ccc8",
    LIGHT = "#10a765";
  const DOCTOR = "Dr Sule",
    PATIENT = "Halima Bello";
  const VIEW = { u0: -18.6, u1: 36.4, v0: -22.6, v1: 8.4 };
  const PARTS = [
    ["gateway", "Gateway", "Every clinic comes in here.", 3, 5.6],
    ["identity", "Identity", "Is this really the doctor?", 7.9, 9.9],
    ["consent", "Consent", "Did Halima say yes?", 11.9, 13.9],
    ["records", "Records", "Puts her summary together.", 16.8, 19.6],
    ["log", "Log", "Nothing leaves until two sites have saved who looked.", 27.7, 35.5],
  ];
  const THINGS = [
    ["Abuja", "Abuja", "Main site"],
    ["Lagos", "Lagos", "Full copy"],
    ["Kano", "Kano", "Full copy"],
    ["internet", "The clinic’s internet", ""],
    ["phone", "Halima’s phone", ""],
  ];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const secs = (t) => `${(t / 1000).toFixed(t < 100 ? 2 : 1)} s`;
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const hull = (pts) => {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => {
      const h = [];
      for (const p of list) {
        while (h.length > 1) {
          const [a, b] = [h.at(-2), h.at(-1)];
          if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(p);
      }
      h.pop();
      return h;
    };
    return [...half(pts), ...half(pts.slice().reverse())];
  };
  const block = (x0, x1, y0, y1, z0, z1) =>
    hull([x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => P(x, y, z)))));
  const inside = (poly, [x, y]) => {
    let hit = false;
    poly.forEach(([ax, ay], i) => {
      const [bx, by] = poly.at(i - 1);
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
    });
    return hit;
  };
  /* A conduit: points on the floor, with its length measured so something can travel along it. */
  const route = (pts) => {
    const p = pts.map(([x, y]) => P(x, y, ZF));
    const d = [0];
    p.slice(1).forEach((q, i) => d.push(d[i] + Math.hypot(q[0] - p[i][0], q[1] - p[i][1])));
    return { p, d, len: d.at(-1) };
  };
  const along = (r, s) => {
    const i = Math.max(
      1,
      r.d.findIndex((v) => v >= s - 1e-6),
    );
    const k = clamp((s - r.d[i - 1]) / (r.d[i] - r.d[i - 1] || 1));
    return [mix(r.p[i - 1][0], r.p[i][0], k), mix(r.p[i - 1][1], r.p[i][1], k)];
  };
  const slice = (r, a, b) => [
    along(r, a),
    ...r.p.filter((_, i) => r.d[i] > a + 0.01 && r.d[i] < b - 0.01),
    along(r, b),
  ];
  const ROAD = {
    Lagos: route([
      [CX + 5.3, PY],
      [0.1, PY],
    ]),
    Abuja: route([
      [CX + 1.6, CY + 3],
      [CX + 1.6, Y.Abuja + PY],
      [0.1, Y.Abuja + PY],
    ]),
    Kano: route([
      [CX - 0.6, CY + 3],
      [CX - 0.6, Y.Kano + PY],
      [0.1, Y.Kano + PY],
    ]),
  };
  const BUS = {};
  for (const a of SITES)
    for (const b of SITES)
      if (a !== b)
        BUS[a + b] = route([
          [LEN - 0.1, Y[a] + PY],
          [XE, Y[a] + PY],
          [XE, Y[b] + PY],
          [LEN - 0.1, Y[b] + PY],
        ]);
  const SPOT = {
    Abuja: block(0, LEN, Y.Abuja - 3.3, Y.Abuja + 3.3, 0, 2.6),
    Lagos: block(0, LEN, -3.3, 3.3, 0, 2.6),
    Kano: block(0, LEN, Y.Kano - 3.3, Y.Kano + 3.3, 0, 2.6),
  };

  class Health {
    constructor(root) {
      this.root = root;
      this.cut = new Set();
      this.solo = false;
      this.runs = 0;
      this.dark = { Kano: 0, Abuja: 0, Lagos: 0 };
      this.there = { Kano: 1, Abuja: 1, Lagos: 1 };
      this.body = 0;
      this.on = false;
      this.build();
      this.plan([{ what: "Abuja", on: false }], 11);
      new ResizeObserver(() => this.size()).observe(this.stage);
      new IntersectionObserver((e) => this.load(e.at(-1).isIntersecting), {
        rootMargin: "900px",
      }).observe(root);
      new IntersectionObserver((e) => this.see(e.at(-1)), { threshold: [0, 0.35] }).observe(
        this.stage,
      );
      still.addEventListener("change", () => this.wake());
    }

    build() {
      const row = ([id, name, note]) =>
        `<li><button type="button" data-cut="${id}" aria-pressed="false"><b>${name}</b><span>${note}</span><i>Cut</i></button></li>`;
      this.root.classList.add("sys");
      this.root.innerHTML = `
      <div class="sys-top">
        <h3>National Health Records</h3>
        <p class="sys-say"></p>
      </div>
      <p class="sys-clock" aria-hidden="true"><b>0</b> ms<small></small></p>
      <div class="sys-stage">
        <canvas aria-hidden="true"></canvas>
        ${SITES.map((s) => `<p class="sys-tag" data-tag="${s}" aria-hidden="true"><b>${s}</b><span></span></p>`).join("")}
        <p class="sys-tag" data-tag="clinic" aria-hidden="true"><b>Clinic</b><span></span></p>
        <ul class="sys-parts">${PARTS.map(([id, n, d]) => `<li data-part="${id}"><b>${n}</b><span>${d}</span></li>`).join("")}</ul>
      </div>
      <p class="sys-sr" role="status"></p>
      <div class="sys-base">
        <div class="sys-cuts">
          <h4>Cut something</h4>
          <ul>${THINGS.map(row).join("")}</ul>
          <p class="sys-acts"><button type="button" data-act="ask">Ask again</button><button type="button" data-act="solo" aria-pressed="false">Take the backup away</button></p>
        </div>
        <div class="sys-did"><h4>What the system did</h4><svg role="img" aria-label="Timeline of the request"></svg></div>
        <div class="sys-body"><h4>What happens to Halima <span>Blood pressure, an illustration</span></h4><svg role="img" aria-label="Halima’s blood pressure"></svg></div>
      </div>
      <p class="sys-foot">A DZND proposal. An example system, timed in simulation. The people are made up, and no agency uses or endorses it.</p>`;
      const $ = (q) => this.root.querySelector(q);
      Object.assign(this, {
        say: $(".sys-say"),
        clock: $(".sys-clock b"),
        stage: $(".sys-stage"),
        canvas: $("canvas"),
        live: $(".sys-sr"),
        trace: $(".sys-did svg"),
        chart: $(".sys-body svg"),
        slow: $(".sys-clock small"),
      });
      this.tags = Object.fromEntries(
        [...this.root.querySelectorAll("[data-tag]")].map((e) => [e.dataset.tag, e]),
      );
      this.parts = [...this.root.querySelectorAll("[data-part]")];
      this.root.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (b && !this.on)
          this.root.scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
        if (b?.dataset.cut) this.press(b.dataset.cut);
        else if (b?.dataset.act === "ask") {
          this.plan([]);
          this.wake();
        } else if (b?.dataset.act === "solo") this.swap();
      });
      this.canvas.addEventListener("click", (e) => {
        const t = this.under(e);
        if (t) this.press(t);
      });
      this.canvas.addEventListener("pointermove", (e) => {
        const t = this.under(e);
        this.canvas.style.cursor = t ? "pointer" : "";
        if (t !== this.over) {
          this.over = t;
          this.frame();
        }
      });
      this.canvas.addEventListener("pointerleave", () => {
        this.over = null;
        this.frame();
      });
      this.ctx = this.canvas.getContext("2d");
    }

    under(e) {
      const r = this.canvas.getBoundingClientRect(),
        c = this.cam;
      const at = [(e.clientX - r.left - c.x) / c.k, (e.clientY - r.top - c.y) / c.k];
      const near = (road) => {
        for (let s = 0; s < road.len; s += 0.4) {
          const p = along(road, s);
          if (Math.hypot(p[0] - at[0], p[1] - at[1]) < 1.1) return true;
        }
      };
      if (inside(this.quad("phone"), at)) return this.solo ? null : "phone";
      if (inside(this.quad("screen"), at)) return null;
      const site = ["Lagos", "Abuja", "Kano"].find(
        (s) => this.there[s] > 0.5 && inside(SPOT[s], at),
      );
      return site ?? (SITES.some((s) => this.there[s] > 0.5 && near(ROAD[s])) ? "internet" : null);
    }
    /* The corners of the clinic's screen or the phone. */
    quad(what) {
      const [ou, ov] = P(CX, CY),
        g = GEO.pts,
        [o, x, y] = ["o", "x", "y"].map((k) => [
          g[`${what}_${k}`][0] + ou,
          g[`${what}_${k}`][1] + ov,
        ]);
      return [o, x, [x[0] + y[0] - o[0], x[1] + y[1] - o[1]], y];
    }

    /* ---- the run ---- */
    /* Plan a new request. What was already cut stays cut from before it; each change lands 26 ms in. */
    plan(changes, seed = 20 + this.runs) {
      this.runs++;
      const held = [...this.cut];
      for (const c of changes) this.cut[c.on ? "delete" : "add"](c.what);
      const mend = changes.filter((c) => c.on),
        cut = changes.filter((c) => !c.on);
      this.ask = held.length ? 1700 : 0;
      this.seed = seed;
      this.changes = [
        ...held.map((what) => ({ t: 1, what, on: false })),
        ...mend.map((c) => ({ ...c, t: 500 })),
        ...cut.map((c) => ({ ...c, t: this.ask + 26 })),
      ];
      this.order = ["Abuja", "Lagos", "Kano"].sort(
        (a, b) =>
          held.includes(a) -
          held.includes(b) +
          mend.some((m) => m.what === b) -
          mend.some((m) => m.what === a),
      );
      this.simulate();
      this.now = this.ask;
      this.rate = 0;
      this.body = 0;
      this.told = false;
      this.marks();
    }
    simulate() {
      const r = (this.r = run({
        seed: this.seed,
        changes: this.changes,
        askAt: this.ask,
        order: this.order,
        sites: this.solo ? ["Abuja"] : SITES,
        trace: true,
        after: 160,
      }));
      this.end = r.t + 120;
      this.from = this.count(
        Object.keys(r.logs).reduce((a, b) =>
          this.count(a, this.ask) >= this.count(b, this.ask) ? a : b,
        ),
        this.ask,
      );
      /* The moments worth slowing down for. */
      const slow = r.mail
        .filter((m) => ["ask", "answer", "note", "yes"].includes(m.kind))
        .map((m) => [m.t, m.u]);
      const ev = r.ev.filter((e) => e.t >= this.ask),
        when = (p) => ev.filter(p).map((e) => e.t);
      when((e) => e.part === "gateway").forEach((t) => slow.push([t, t + 23]));
      const saved = when((e) => e.what === "on two sites");
      when((e) => e.part === "log" && e.what === "in").forEach((t) =>
        slow.push([t, Math.min(saved.find((s) => s > t) ?? t + 25, t + 60)]),
      );
      when((e) => e.what === "stands for leader").forEach((t) => {
        const won = when((e) => e.what === "leads").find((s) => s > t && s < t + 80);
        if (won) slow.push([t - 2, won]);
      });
      this.changes.forEach((c) => c.t > 1 && slow.push([c.t - 4, c.t + 8]));
      slow.push([r.t - 6, r.t + 4]);
      slow.sort((a, b) => a[0] - b[0]);
      this.slowed = slow.reduce(
        (o, [a, b]) => (
          o.length && a - o.at(-1)[1] < 12
            ? (o.at(-1)[1] = Math.max(o.at(-1)[1], b))
            : o.push([a, b]),
          o
        ),
        [],
      );
    }
    pace(t) {
      if (this.slowed.some(([a, b]) => t >= a - 0.01 && t < b)) return [12, Infinity];
      const next = this.slowed.find(([a]) => a > t)?.[0] ?? this.end,
        last = this.slowed.filter(([, b]) => b <= t).at(-1)?.[1] ?? this.ask;
      return [clamp((next - last) / 1.5, 30, 1600), next];
    }
    press(what) {
      if (this.solo && what !== "Abuja" && what !== "internet") return;
      const on = this.cut.has(what);
      if (this.playing()) {
        this.cut[on ? "delete" : "add"](what);
        this.changes.push({ t: this.now + 0.01, what, on });
        this.simulate();
        this.marks();
      } else this.plan([{ what, on }]);
      this.wake();
    }
    swap() {
      this.solo = !this.solo;
      this.cut.clear();
      this.plan([{ what: "Abuja", on: false }]);
      this.wake();
    }
    playing() {
      return this.on && this.now < this.r.t;
    }
    count(s, t, k = 1) {
      const h = this.r.logs[s]?.hist;
      if (!h) return 0;
      let i = h.length - 1;
      while (i > 0 && h[i][0] > t) i--;
      return h[i][k];
    }
    past(f) {
      return this.r.ev.filter((e) => e.t <= this.now && f(e));
    }
    isCut(what, t = this.now) {
      return this.changes.filter((c) => c.what === what && c.t <= t).at(-1)?.on === false;
    }

    /* ---- what it says ---- */
    marks() {
      this.root.querySelectorAll("[data-cut]").forEach((b) => {
        const c = this.cut.has(b.dataset.cut);
        b.setAttribute("aria-pressed", c);
        b.querySelector("i").textContent = c ? "Bring back" : "Cut";
        b.parentNode.hidden =
          this.solo && b.dataset.cut !== "Abuja" && b.dataset.cut !== "internet";
      });
      const solo = this.root.querySelector("[data-act=solo]");
      solo.textContent = this.solo ? "Put the backup back" : "Take the backup away";
      solo.setAttribute("aria-pressed", this.solo);
    }
    result() {
      const { how, t } = this.r,
        s = secs(t - this.ask);
      return (
        {
          record: [`Her record arrived in ${s}.`, 1],
          "last saved copy": [`One site left. Her last saved copy arrived in ${s}.`, 1],
          "signed copy on her phone": [
            `No answer anywhere. Her phone had a signed copy, read in ${s}.`,
            1,
          ],
          "no record": ["No backup, so no record. Penicillin is given.", 0],
        }[how] ?? ["Nothing arrived. Penicillin waits until she is asked.", 1]
      );
    }
    words() {
      if (this.now >= this.r.t) return this.result()[0];
      const e = this.past((e) => e.t >= this.ask).at(-1);
      if (!e) return "The doctor asks for Halima’s record.";
      const first = !this.past((x) => x.what.startsWith("no answer")).length;
      if (e.thing) {
        const n =
          { internet: "The clinic’s internet", phone: "Halima’s phone" }[e.thing] ?? e.thing;
        return `${n} is ${e.what === "cut" ? "cut" : "back"}.`;
      }
      if (e.what.startsWith("asks"))
        return first
          ? "The doctor asks for Halima’s record."
          : `No answer. The clinic tries ${e.what.slice(5)}.`;
      if (e.what === "stands for leader") return `${e.site} asks to take over.`;
      if (e.what === "leads") return `${e.site} is in charge.`;
      if (e.what.startsWith("reads her phone")) return "No answer. The doctor taps her phone.";
      if (e.what === "on two sites")
        return this.solo
          ? "Who looked is saved. Now the record can go."
          : "Saved on two sites. Now the record can go.";
      if (e.part === "log")
        return e.what === "in"
          ? `${e.site} saves who looked before anything leaves.`
          : "One site left, so it sends the last saved copy.";
      if (e.what === "nothing reached") return "No answer, and her phone is off.";
      return (
        {
          gateway: first ? "The doctor asks for Halima’s record." : `${e.site} takes the request.`,
          identity: `${e.site} checks who is asking.`,
          consent: `${e.site} checks that Halima said yes.`,
          records: `${e.site} puts her summary together.`,
        }[e.part] ?? ""
      );
    }
    leader() {
      const l = this.past((e) => e.what === "leads").at(-1)?.site ?? "Abuja";
      return this.isCut(l) ? null : l;
    }

    /* ---- time ---- */
    load(near) {
      if (!near || this.pics) return;
      const small = Math.min(innerWidth, screen.width) < 700;
      this.pics = {};
      this.ready = Promise.all(
        Object.keys(GEO.at).map(async (n) => {
          const i = new Image();
          i.src = `${HERE}${small ? "small" : "large"}/${n}.webp`;
          /* A part that fails to load is left out; everything else still works. */
          await i.decode().then(
            () => (this.pics[n] = i),
            () => {},
          );
        }),
      )
        .then(() => document.fonts?.load('600 condensed 20px "Instrument Sans"').catch(() => {}))
        .then(
          () => {
            this.root.classList.add("is-ready");
            this.loaded = true;
            this.size();
            this.wake();
          },
          () => this.root.classList.add("is-ready"),
        );
    }
    see({ isIntersecting, intersectionRatio }) {
      this.on = isIntersecting && (this.on || this.seen || intersectionRatio >= 0.35);
      this.seen ||= this.on;
      if (this.on) this.wake();
    }
    wake() {
      if (!this.loaded || !this.on) return;
      if (still.matches) {
        this.now = this.end;
        this.body = 1;
        for (const s of SITES) {
          this.dark[s] = +this.isCut(s);
          this.there[s] = +(!this.solo || s === "Abuja");
        }
        this.cam = this.aim();
        this.frame();
        this.tell();
        return;
      }
      if (!this.raf) {
        this.last = 0;
        this.raf = requestAnimationFrame((t) => this.tick(t));
      }
    }
    tick(t) {
      const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 0.016;
      this.last = t;
      const [want, stop] = this.pace(this.now);
      this.rate = mix(this.rate, want, 1 - Math.exp(-dt * 9));
      if (this.rate > want * 1.6) this.rate = want * 1.6;
      this.now = Math.min(this.now + dt * this.rate, stop, this.end);
      let busy = this.now < this.end;
      if (this.now >= this.r.t) {
        this.tell();
        this.body = Math.min(1, this.body + dt / 5.5);
        busy ||= this.body < 1;
      }
      for (const s of SITES) {
        const a = +this.isCut(s),
          b = +(!this.solo || s === "Abuja");
        if (this.dark[s] !== a) {
          this.dark[s] = clamp(this.dark[s] + (a ? dt : -dt) / 0.34);
          busy = true;
        }
        if (this.there[s] !== b) {
          this.there[s] = clamp(this.there[s] + (b ? dt : -dt) / 0.6);
          busy = true;
        }
      }
      if (this.cam) {
        const to = this.aim(),
          k = 1 - Math.exp(-dt * 2.6),
          c = this.cam;
        if (Math.abs(to.k - c.k) + Math.abs(to.x - c.x) + Math.abs(to.y - c.y) > 0.3) {
          busy = true;
          for (const n of ["x", "y", "k"]) c[n] = mix(c[n], to[n], k);
        }
      }
      this.frame();
      this.raf = busy && this.on ? requestAnimationFrame((u) => this.tick(u)) : 0;
    }
    tell() {
      if (!this.told) {
        this.told = true;
        this.live.textContent = this.result()[0];
      }
    }

    /* ---- where to look ---- */
    size() {
      const w = this.stage.clientWidth,
        h = this.stage.clientHeight,
        d = Math.min(devicePixelRatio || 1, 2);
      if (!w || !h) return;
      Object.assign(this, { w, h, d, narrow: w < 700 });
      this.canvas.width = Math.round(w * d);
      this.canvas.height = Math.round(h * d);
      this.cam = this.aim();
      this.frame();
    }
    aim() {
      const { w, h } = this,
        fit = (u0, u1, v0, v1) => {
          const k = Math.min(w / (u1 - u0), h / (v1 - v0));
          return { k, x: w / 2 - ((u0 + u1) / 2) * k, y: h / 2 - ((v0 + v1) / 2) * k };
        };
      if (!this.narrow) return fit(VIEW.u0, VIEW.u1, VIEW.v0, VIEW.v1);
      const all = fit(-18, 35.6, -21.5, 8);
      const to = (p, k) => ({ k, x: w * 0.5 - p[0] * k, y: h * 0.5 - p[1] * k });
      if (still.matches || !this.loaded) return all;
      if (this.now >= this.r.t)
        return this.now < this.end || this.body < 0.3 ? to([-9.6, 0.6], 19) : all;
      const m = this.r.mail.find(
        (m) => ["ask", "answer"].includes(m.kind) && m.t <= this.now && m.u > this.now,
      );
      if (m) {
        const s = m.a === "clinic" ? m.b : m.a,
          r = ROAD[s],
          f = (this.now - m.t) / (m.u - m.t);
        return to(along(r, r.len * (m.a === "clinic" ? f : 1 - f)), 15);
      }
      const s = this.serving();
      if (s && this.head(s) < LEN) {
        const x = this.head(s);
        return to(
          x > 20 ? P(26, Y[s] + (s === "Kano" ? -3 : 3), 1) : P(x, Y[s], 1),
          x > 20 ? 12 : 17,
        );
      }
      const vote = this.past((e) => e.what === "stands for leader").at(-1);
      if (vote && this.now - vote.t < 60) return to(P(29, 8.4, 1), 11.5);
      return all;
    }
    /* The site handling the request, and how far through it the request has got. */
    serving() {
      const e = this.past(
        (e) => e.t >= this.ask && (e.part === "gateway" || e.what.startsWith("asks ")),
      ).at(-1);
      return e?.part === "gateway" && !this.isCut(e.site) ? e.site : null;
    }
    head(s) {
      const ev = this.past(
        (e) =>
          e.site === s && e.t >= this.ask && e.what === "in" && PARTS.some((p) => p[0] === e.part),
      ).slice(-5);
      const e = ev.at(-1);
      if (!e) return 0;
      const i = PARTS.findIndex((p) => p[0] === e.part),
        took = [2, 3, 4, 14, 8][i];
      return mix(i ? PARTS[i - 1][4] : 0, PARTS[i][4], clamp((this.now - e.t) / took));
    }

    /* ---- drawing ---- */
    pic(n, u = 0, v = 0) {
      const a = GEO.at[n],
        i = this.pics[n];
      if (i) this.ctx.drawImage(i, a[0] + u, a[1] + v, a[2], a[3]);
    }
    clip(poly, f) {
      const g = this.ctx;
      g.save();
      g.beginPath();
      poly.forEach((p, i) => g[i ? "lineTo" : "moveTo"](p[0], p[1]));
      g.closePath();
      g.clip();
      f();
      g.restore();
    }
    pipe(pts, color, wide) {
      const g = this.ctx;
      g.beginPath();
      g.moveTo(...pts[0]);
      for (let i = 1; i < pts.length - 1; i++)
        g.arcTo(
          ...pts[i],
          ...pts[i + 1],
          Math.min(
            0.7,
            Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / 2,
            Math.hypot(pts[i][0] - pts[i + 1][0], pts[i][1] - pts[i + 1][1]) / 2,
          ),
        );
      g.lineTo(...pts.at(-1));
      g.lineWidth = wide;
      g.strokeStyle = color;
      g.stroke();
    }
    frame() {
      if (!this.loaded || !this.cam || !this.w) return;
      const g = this.ctx,
        { d, cam } = this;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      g.setTransform(cam.k * d, 0, 0, cam.k * d, cam.x * d, cam.y * d);
      g.lineCap = "butt";
      g.lineJoin = "round";
      this.roads();
      const top = Math.max(...Object.keys(this.r.logs).map((s) => this.count(s, this.now)));
      this.slide = Math.max(0, top - 60);
      for (const s of ["Kano", "Abuja", "Lagos"]) if (this.there[s] > 0) this.site(s);
      this.clinic();
      this.talk();
      this.lanes();
      this.pressure();
    }
    roads() {
      const off = this.isCut("internet");
      for (const s of ["Kano", "Abuja", "Lagos"]) {
        this.ctx.globalAlpha = this.there[s];
        const r = ROAD[s],
          broken = off || this.isCut(s),
          gap = off ? [1.5, 2.9] : [r.len - 3.3, r.len - 1.5];
        const asked = this.r.mail
            .filter((m) => m.kind === "ask" && m.b === s && m.t <= this.now)
            .at(-1),
          serve = this.serving() === s;
        const line = (a, b, c, w) => {
          if (b - a < 0.05) return;
          if (!broken) return this.pipe(slice(r, a, b), c, w);
          if (a < gap[0]) this.pipe(slice(r, a, Math.min(b, gap[0])), c, w);
          if (b > gap[1]) this.pipe(slice(r, Math.max(a, gap[1]), b), c, w);
        };
        line(0, r.len, LINE, 0.13);
        if (off) line(0, gap[0], RED, 0.17);
        if (asked && !(this.now > this.r.t && !serve && !broken)) {
          const f = clamp((this.now - asked.t) / (asked.u - asked.t));
          if (broken) line(0, Math.min(gap[0], r.len * f), RED, 0.17);
          else if (serve || f < 1) line(0, r.len * f, LIGHT, 0.18);
        }
        const back = this.r.mail.find(
          (m) => m.kind === "answer" && m.a === s && m.t <= this.now && m.u >= this.now,
        );
        if (back) {
          const x = r.len * (1 - (this.now - back.t) / (back.u - back.t));
          line(Math.max(0, x - 1.4), Math.min(r.len, x + 1.4), GREEN, 0.32);
        }
      }
      this.ctx.globalAlpha = Math.min(this.there.Kano, this.there.Lagos);
      if (this.ctx.globalAlpha) {
        this.pipe(BUS.LagosKano.p, LINE, 0.13);
        const cut = this.isCut("Abuja"),
          y = Y.Abuja + PY,
          bit = (a, b, c) => this.pipe([P(a, y, ZF), P(b, y, ZF)], c, 0.13);
        if (cut) {
          bit(LEN, LEN + 0.7, RED);
          bit(LEN + 1.6, XE, RED);
        } else bit(LEN, XE, LINE);
        for (const m of this.r.mail) {
          if (m.t > this.now || m.u < this.now || !BUS[m.a + m.b] || this.isCut(m.a)) continue;
          const r = BUS[m.a + m.b],
            x = (r.len * (this.now - m.t)) / (m.u - m.t),
            long = { log: 1.1, beat: 0.35 }[m.kind] ?? 0.7;
          this.pipe(
            slice(r, Math.max(0, x - long), Math.min(r.len, x + long)),
            { stand: INK, vote: INK, beat: "#8c9994" }[m.kind] ?? GREEN,
            m.kind === "beat" ? 0.2 : 0.27,
          );
        }
      }
      this.ctx.globalAlpha = 1;
    }
    site(s) {
      const g = this.ctx,
        [u, v] = P(0, Y[s]),
        k = this.dark[s];
      /* Losing power flickers once before it goes. */
      const gone = this.isCut(s) ? (k < 0.25 ? k * 3 : k < 0.45 ? 0.25 : k < 1 ? 0.8 : 1) : k;
      g.save();
      g.translate(u, v);
      g.globalAlpha = this.there[s];
      if (gone < 1) this.whole(s, false);
      if (gone > 0) {
        g.globalAlpha = this.there[s] * gone;
        this.whole(s, true);
      }
      if (this.over === s) {
        g.globalAlpha = 1;
        g.beginPath();
        block(0, LEN, -3.3, 3.3, 0, 0.55).forEach((p, i) => g[i ? "lineTo" : "moveTo"](...p));
        g.closePath();
        g.lineWidth = 2 / this.cam.k;
        g.strokeStyle = this.isCut(s) ? GREEN : RED;
        g.stroke();
      }
      g.restore();
    }
    whole(s, off) {
      const lit = !off && (this.serving() === s ? this.head(s) : 0);
      this.pic(off ? "cut" : "ready");
      if (lit) this.clip(block(-0.5, lit, -3.4, 3.4, 0.3, 4.2), () => this.pic("lit"));
      this.glass(7.9, "Identity", lit > 8.8 && DOCTOR, "Clinic", off);
      this.glass(11.9, "Consent", lit > 12.8 && "Yes", PATIENT, off);
      /* One blade for every entry this site holds. Green ones are new and safe on two sites. */
      const n = this.count(s, this.now) - this.slide,
        safe = this.count(s, this.now, 2) - this.slide,
        from = this.from - this.slide;
      const look =
        this.r.ev
          .filter((e) => e.what === "on two sites")
          .map((e) => e.entry - 1 - this.slide)
          .find((i) => i < n && i >= 0) ?? -1;
      const part = (a, b, pic) => {
        if (b > a)
          this.clip(
            block(
              LOG + 0.04 + a * PITCH,
              LOG + 0.04 + b * PITCH,
              -2.27,
              1.17,
              FLOOR,
              FLOOR + TALL + 0.03,
            ),
            () => this.pic(pic),
          );
      };
      const run_ = (a, b) => {
        if (off) return part(a, b, "dark");
        const m = clamp(Math.min(safe, b), a, b),
          f = clamp(from, a, m);
        part(m, b, "old");
        part(f, m, "new");
        part(a, f, "old");
      };
      if (look < 0) return run_(0, clamp(n, 0, 62));
      run_(look + 1, clamp(n, 0, 62));
      const [du, dv] = P((look - 30) * PITCH, 0);
      const x = LOG + 0.15 + look * PITCH;
      this.clip(block(x - 0.09, x + 0.09, -2.27, 1.17, FLOOR, FLOOR + TALL + 0.78), () =>
        this.pic("look", du, dv),
      );
      run_(0, look);
    }
    /* Writing on a tilted face: o is its top left corner, x and y its edges, w how many units wide it is written. */
    face(o, x, y, w, f) {
      const g = this.ctx,
        h = (w * Math.hypot(...y)) / Math.hypot(...x);
      g.save();
      g.transform(x[0] / w, x[1] / w, y[0] / h, y[1] / h, o[0], o[1]);
      g.textBaseline = "alphabetic";
      f(g, h);
      g.restore();
    }
    glass(cx, name, big, small, off) {
      const o = P(cx - 1.55, 1.43, 1.45),
        x = P(3.1, 0),
        y = P(0, -3.96);
      this.face(o, x, y, 360, (g) => {
        const f = (w, s) => (g.font = `${w} condensed ${s}px "Instrument Sans", sans-serif`);
        g.fillStyle = off ? "#76827d" : INK;
        f(600, 66);
        g.fillText(name, 26, 84);
        g.fillRect(26, 112, 308, off ? 2 : 4);
        if (!big) return;
        g.fillStyle = big === "Yes" ? GREEN : INK;
        f(700, big === "Yes" ? 140 : 92);
        g.fillText(big, 26, big === "Yes" ? 250 : 222);
        g.fillStyle = "#46534e";
        f(600, 46);
        g.fillText(small, 26, 314);
      });
    }
    clinic() {
      const g = this.ctx,
        [u, v] = P(CX, CY);
      this.pic("clinic", u, v);
      const show = (what, w, f) => {
        const [o, x, , y] = this.quad(what);
        this.face(o, [x[0] - o[0], x[1] - o[1]], [y[0] - o[0], y[1] - o[1]], w, f);
      };
      const f = (w, s) => (g.font = `${w} condensed ${s}px "Instrument Sans", sans-serif`);
      const over = this.now >= this.r.t,
        how = this.r.how;
      const paper = (w, h, c) => {
        g.fillStyle = c;
        g.beginPath();
        g.roundRect(3, 3, w - 6, h - 6, 16);
        g.fill();
      };
      show("screen", 560, () => {
        paper(560, 360, "rgb(252 253 253/.86)");
        g.fillStyle = INK;
        f(700, 62);
        g.fillText(PATIENT, 34, 82);
        const bar = (c, t, s = 50) => {
          g.fillStyle = c;
          g.beginPath();
          g.roundRect(34, 116, 492, 88, 10);
          g.fill();
          g.fillStyle = "#fff";
          f(700, s);
          g.fillText(t, 54, 176);
        };
        const note = (t, c = "#46534e") => {
          g.fillStyle = c;
          f(600, 42);
          g.fillText(t, 34, 268);
        };
        if (!over) {
          g.fillStyle = "#46534e";
          f(600, 46);
          g.fillText("Asking for her record", 34, 166);
          g.fillStyle = "#d5dcd9";
          g.fillRect(34, 196, 492, 10);
          g.fillStyle = INK;
          g.fillRect(34, 196, 492 * clamp((this.now - this.ask) / (this.r.t - this.ask)), 10);
        } else if (how === "no record") {
          bar(RED, "No record found");
          note("Penicillin is given", RED);
        } else if (how.startsWith("not known")) {
          bar(INK, "Allergies not known", 48);
          note("Ask her first");
        } else {
          bar(INK, "Allergic to penicillin");
          note(
            { "last saved copy": "Last saved copy", "signed copy on her phone": "From her phone" }[
              how
            ] ?? "Penicillin held",
          );
        }
      });
      show("phone", 190, () => {
        if (this.isCut("phone")) return paper(190, 390, "#171d1b");
        paper(190, 390, "rgb(252 253 253/.86)");
        g.fillStyle = INK;
        f(700, 31);
        ["Share your", "record with", "this clinic?"].forEach((t, i) =>
          g.fillText(t, 18, 84 + i * 34),
        );
        g.fillStyle = GREEN;
        g.beginPath();
        g.roundRect(16, 252, 158, 108, 20);
        g.fill();
        g.fillStyle = "#fff";
        f(700, 62);
        g.textAlign = "center";
        g.fillText("Yes", 95, 328);
      });
    }

    /* ---- words around it ---- */
    text(el, t) {
      if (el.textContent !== t) el.textContent = t;
    }
    talk() {
      const { cam } = this,
        over = this.now >= this.r.t,
        lead = this.leader(),
        serve = this.serving();
      this.text(this.say, this.words());
      this.say.classList.toggle("is-bad", over && !this.result()[1]);
      this.text(this.clock, String(Math.round(Math.min(this.now, this.r.t) - this.ask)));
      this.text(
        this.slow,
        this.now >= this.end
          ? this.narrow
            ? ""
            : this.cut.size
              ? "Press a site to cut it or bring it back"
              : "Press a site to cut it"
          : "Slowed down to follow",
      );
      const place = (el, [u, v]) =>
        (el.style.transform = `translate(${(cam.x + u * cam.k).toFixed(1)}px,${(cam.y + v * cam.k).toFixed(1)}px)`);
      for (const s of SITES) {
        const el = this.tags[s],
          cut = this.isCut(s),
          standing =
            this.past((e) => e.site === s && /stands|leads/.test(e.what)).at(-1)?.what ===
              "stands for leader" && !lead;
        place(el, this.w < 1000 && s === "Lagos" ? P(1.7, -5.4, 0) : P(-0.7, Y[s] - 1.9, 0.5));
        el.style.opacity = this.there[s];
        el.classList.toggle("is-bad", cut);
        el.classList.toggle("is-good", !cut && lead === s && (serve === s || s !== "Abuja"));
        this.text(
          el.lastElementChild,
          cut
            ? "No power"
            : lead === s
              ? "In charge"
              : standing
                ? "Asking for votes"
                : this.solo
                  ? ""
                  : "Full copy",
        );
      }
      place(this.tags.clinic, P(CX - 5.7, CY - 3.2, 0));
      const home = this.solo ? "Abuja" : "Lagos",
        at = serve && this.head(serve),
        now = serve && !over ? PARTS.find((p) => at <= p[4])?.[0] : null;
      this.parts.forEach((el, i) => {
        const p = PARTS[i];
        el.classList.toggle("is-now", p[0] === now);
        if (this.narrow) {
          el.hidden = p[0] !== now || serve !== home; // only the front board has room under it
          el.style.removeProperty("--drop");
          if (!el.hidden) {
            const [u, v] = P(p[3] - 1.5, Y[serve] - 3.6, 0);
            place(el, [Math.min(u, (this.w - el.offsetWidth - 16 - cam.x) / cam.k), v]);
          }
          return;
        }
        el.hidden = false;
        const [u, v] = P(p[3], Y[home] - 3.3, 0.2);
        const low = this.solo ? P(3, Y.Abuja - 3.3)[1] + 2.6 : 3.6;
        place(el, [u, v]);
        el.style.setProperty("--drop", `${((low - v) * cam.k).toFixed(1)}px`);
      });
    }
    lanes() {
      const box = this.trace,
        W = Math.max(280, box.parentNode.clientWidth),
        wide = Math.max(800, Math.ceil((this.r.t - this.ask) / 200) * 200),
        t0 = this.ask,
        now = Math.min(this.now, this.r.t);
      const left = 58,
        X = (t) => left + ((t - t0) / wide) * (W - left - 14),
        names = ["Clinic", ...(this.solo ? ["Abuja"] : ["Abuja", "Lagos", "Kano"])],
        H = 26 + names.length * 34;
      const step = wide <= 800 ? 200 : wide <= 1600 ? 400 : 1000;
      let o = "";
      for (let i = 0; i <= wide; i += step)
        o += `<line x1="${X(t0 + i)}" x2="${X(t0 + i)}" y1="18" y2="${H - 6}" stroke="rgb(13 21 18/.1)"/><text x="${X(t0 + i)}" y="11" text-anchor="middle" class="q">${i ? i : "0 ms"}</text>`;
      const bar = (a, b, y, c) => {
        b = Math.min(b, now);
        return a <= now && b >= a
          ? `<rect x="${X(a).toFixed(1)}" y="${y}" width="${Math.max(2, X(b) - X(a)).toFixed(1)}" height="16" fill="${c}"/>`
          : "";
      };
      const ev = this.r.ev.filter((e) => e.t >= t0),
        y = (n) => 26 + names.indexOf(n) * 34;
      names.forEach((n) => (o += `<text x="0" y="${y(n) + 13}">${n}</text>`));
      const kept = ev.find((e) => e.what === "on two sites"),
        wrote =
          kept && ev.filter((e) => e.part === "log" && e.what === "in" && e.t < kept.t).at(-1);
      const votes = this.r.mail.filter((m) => m.kind === "vote" && m.t >= t0),
        second =
          kept &&
          names.slice(1).find((s) => s !== kept.site && this.count(s, kept.t) >= kept.entry);
      const last = this.r.mail.filter((m) => m.kind === "answer" && m.ok).at(-1),
        ask = this.r.mail.filter((m) => m.kind === "ask" && (!last || m.b === last.a)).at(-1);
      const lucky = last && this.r.how !== "no record" ? ask.t : this.r.t;
      o +=
        bar(t0, lucky, y("Clinic"), "#c3ccc8") +
        (Math.min(lucky, now) - t0 > wide * 0.3
          ? `<text x="${X(t0) + 8}" y="${y("Clinic") + 12.5}" class="q">waiting</text>`
          : "") +
        (lucky < this.r.t ? bar(lucky, this.r.t, y("Clinic"), GREEN) : "");
      if (this.r.how === "signed copy on her phone")
        o += bar(ev.find((e) => e.what.startsWith("reads"))?.t, this.r.t, y("Clinic"), GREEN);
      for (const s of names.slice(1)) {
        ev.filter((e) => e.site === s && e.part === "gateway").forEach((e) => {
          const cut = this.changes.find((c) => c.what === s && !c.on && c.t > e.t)?.t ?? Infinity,
            saved = ev.find((x) => x.what === "on two sites" && x.t > e.t)?.t ?? this.r.t;
          o += bar(e.t, Math.min(cut, saved), y(s), cut < saved ? RED : GREEN);
        });
        ev.filter((e) => e.site === s && e.what === "stands for leader").forEach((e) => {
          const won = ev.find((x) => x.what === "leads" && x.site === s && x.t > e.t)?.t;
          o +=
            bar(e.t, won ?? e.t + 20, y(s), INK) +
            (won <= now && wide <= 1000
              ? `<text x="${X(won) + 6}" y="${y(s) + 12.5}" class="q">takes over</text>`
              : "");
        });
        votes
          .filter((m) => m.a === s)
          .forEach(
            (m) =>
              (o +=
                bar(m.t, m.u, y(s), INK) +
                (m.u <= now && wide <= 1000
                  ? `<text x="${X(m.u) + 6}" y="${y(s) + 12.5}" class="q">agrees</text>`
                  : "")),
          );
        if (s === second) o += bar(wrote.t, kept.t, y(s), GREEN);
        let from = null;
        for (const c of [
          ...this.changes.filter((c) => c.what === s).sort((a, b) => a.t - b.t),
          { t: now, on: true },
        ]) {
          if (!c.on) from ??= Math.max(t0, c.t);
          else if (from !== null && from <= now) {
            o += `<line x1="${X(from)}" x2="${X(Math.min(c.t, now))}" y1="${y(s) + 8}" y2="${y(s) + 8}" stroke="${RED}" stroke-width="2"/>`;
            from = null;
          }
        }
      }
      if (now < this.r.t)
        o += `<line x1="${X(now)}" x2="${X(now)}" y1="18" y2="${H - 6}" stroke="${INK}"/>`;
      box.setAttribute("viewBox", `0 0 ${W} ${H}`);
      box.style.height = `${H}px`;
      if (this.drawn !== o) box.innerHTML = this.drawn = o;
    }
    pressure() {
      const box = this.chart,
        W = Math.max(280, box.parentNode.clientWidth),
        H = 164,
        X = (m) => 34 + (m / 10) * (W - 40),
        V = (v) => 14 + ((136 - v) / 100) * (H - 40);
      const good = [
          [0, 128],
          [2, 126],
          [4, 129],
          [6, 127],
          [8, 128],
          [10, 127],
        ],
        bad = [
          [0, 128],
          [1.2, 126],
          [2.4, 112],
          [3.6, 84],
          [4.8, 58],
          [5.8, 46],
        ];
      const draw = (p, upto) => {
        let d = `M${X(0)} ${V(p[0][1])}`;
        for (let i = 1; i < p.length; i++) {
          const [[a, b], [c, e]] = [p[i - 1], p[i]];
          if (a >= upto) break;
          for (let k = 1; k <= 8; k++) {
            const m = mix(a, c, k / 8);
            if (m > upto + 0.01) break;
            const q = k / 8;
            d += `L${X(m).toFixed(1)} ${V(mix(b, e, q * q * (3 - 2 * q))).toFixed(1)}`;
          }
        }
        return d;
      };
      const well = this.result()[1],
        over = this.now >= this.r.t,
        m = over ? this.body * (well ? 10 : 7) : 0;
      let o =
        [120, 80, 40]
          .map(
            (v) =>
              `<line x1="34" x2="${W - 6}" y1="${V(v)}" y2="${V(v)}" stroke="rgb(13 21 18/.1)"/><text x="26" y="${V(v) + 4}" text-anchor="end" class="q">${v}</text>`,
          )
          .join("") +
        [0, 2, 4, 6, 8, 10]
          .map(
            (v) =>
              `<text x="${X(v)}" y="${H - 2}" text-anchor="${v === 10 ? "end" : "middle"}" class="q">${v ? v : "0 min"}</text>`,
          )
          .join("");
      const other = well ? bad : good,
        tone = well ? RED : GREEN;
      if (over && this.body > 0.75)
        o += `<g opacity="${((this.body - 0.75) * 4).toFixed(2)}"><path d="${draw(other, 10)}" fill="none" stroke="${tone}" stroke-width="1.5" stroke-dasharray="2 5"/><text x="${well ? X(5.8) + 12 : X(10)}" y="${well ? V(46) + 4 : V(128) - 9}" text-anchor="${well ? "start" : "end"}" class="${well ? "r" : "g"}">${well ? "No backup" : "With the backup"}</text></g>`;
      if (over) {
        o += `<path d="${draw(well ? good : bad, m)}" fill="none" stroke="${well ? GREEN : RED}" stroke-width="3" stroke-linecap="round"/>`;
        const say = (t, at, v, dx = 14) =>
          m >= at
            ? `<text x="${X(at) + dx}" y="${V(v) + 4}" class="${well ? "g" : "r"}">${t}</text>`
            : "";
        if (well)
          o +=
            m > 6
              ? `<text x="${X(10)}" y="${V(128) + 22}" text-anchor="end" class="g">Penicillin held. She is well.</text>`
              : "";
        else
          o +=
            say("Hives. Her throat swells.", 2.4, 112) +
            say("She struggles to breathe.", 3.6, 84) +
            say("She collapses.", 5.8, 46);
      }
      box.setAttribute("viewBox", `0 0 ${W} ${H}`);
      box.style.height = `${H}px`;
      if (this.charted !== o) box.innerHTML = this.charted = o;
    }
  }
  const start = () =>
    document.querySelectorAll('[data-system="health"]').forEach((el) => {
      if (!el.dataset.live) {
        el.dataset.live = "yes";
        el.system = new Health(el);
      }
    });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();

(() => {
  /*
   * Four live systems. Each one is a small simulation: requests really queue, really fail and really recover, and what
   * the drawing shows is the state of the parts at that moment. Tap a part to break it, tap again to mend it.
   */
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SVG = "http://www.w3.org/2000/svg";
  const io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const out = (t) => 1 - (1 - t) ** 3;
  const flat = (t) => t;
  const mix = (a, b, k) => a + (b - a) * k;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const naira = (n) => `₦${n.toLocaleString("en-NG")}`;

  /** One SVG element, with its attributes, inside its parent. */
  const draw = (tag, attrs = {}, parent = null, text = null) => {
    const el = document.createElementNS(SVG, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    if (text !== null) el.textContent = text;
    parent?.append(el);
    return el;
  };
  const put = (el, x, y, extra = "") =>
    el.setAttribute("transform", `translate(${x} ${y}) ${extra}`);

  class Sim {
    constructor(def, host) {
      this.def = def;
      this.host = host;
      this.t = 0;
      this.jobs = new Set();
      this.off = new Set();
      this.parts = {};
      this.past = [];
      this.held = 0;
      this.svg = draw("svg", { viewBox: "0 0 600 470", class: "arch-draw", role: "group" });
      this.svg.setAttribute("aria-label", def.alt);
      def.build(this);
      this.top = draw("g", { class: "arch-top" }, this.svg);
      def.run(this);
    }
    /** Moves this system's own clock on. Paused, hidden or stepped, the clock simply stops. */
    tick(ms) {
      const step = ms * (this.hurry?.() ? 1.9 : 1);
      this.t += step;
      for (const job of [...this.jobs]) if (job(step)) this.jobs.delete(job);
    }
    each(fn) {
      this.jobs.add((dt) => void fn(this.t, dt));
    }
    wait(ms) {
      const end = this.t + ms;
      return new Promise((done) => this.jobs.add(() => this.t >= end && (done(), true)));
    }
    until(ready) {
      return ready()
        ? Promise.resolve()
        : new Promise((done) => this.jobs.add(() => ready() && (done(), true)));
    }
    tween(ms, fn, ease = io) {
      const from = this.t;
      return new Promise((done) =>
        this.jobs.add(() => {
          const k = clamp((this.t - from) / ms);
          fn(ease(k));
          return k === 1 && (done(), true);
        }),
      );
    }
    /** Moves an element along a path, or between two of its points (0 to 1). */
    ride(el, path, ms, a = 0, b = 1, ease = io) {
      return this.tween(
        ms,
        (k) => {
          const p = path.getPointAtLength(path.getTotalLength() * mix(a, b, k));
          put(el, p.x, p.y);
        },
        ease,
      );
    }
    fade(el, to, ms = 260) {
      const from = Number(el.getAttribute("opacity") ?? 1);
      return this.tween(ms, (k) => el.setAttribute("opacity", mix(from, to, k)), flat);
    }

    /** A part of the system: something with a name that can be broken and mended. */
    part(id, x, y, w, h, parent = this.svg) {
      const g = draw("g", { class: "arch-part", role: "button", tabindex: 0 }, parent);
      const art = draw("g", {}, g);
      draw("rect", { class: "arch-hit", x, y, width: w, height: h }, g);
      const name = this.def.names[id];
      g.setAttribute("aria-label", `${name}, working. Break it`);
      g.setAttribute("aria-pressed", "false");
      g.addEventListener("click", () => this.toggle(id));
      g.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        this.toggle(id);
      });
      this.parts[id] = { g, art, x, y, w, h };
      return art;
    }
    toggle(id) {
      const now = !this.off.has(id);
      if (now) this.off.add(id);
      else this.off.delete(id);
      const { g } = this.parts[id];
      g.classList.toggle("off", now);
      g.setAttribute("aria-pressed", String(now));
      g.setAttribute(
        "aria-label",
        `${this.def.names[id]}, ${now ? "broken. Mend it" : "working. Break it"}`,
      );
      this.def.touched?.(this, id, now);
      const line =
        this.def.lines[id]?.[now ? 0 : 1] ?? `${this.def.names[id]} is ${now ? "down" : "back"}.`;
      this.held = 0;
      this.say(line, 1700);
      this.host.told(line);
      this.host.woke?.();
    }
    up(id) {
      return !this.off.has(id);
    }

    /** The line under the drawing. A reaction to the visitor's own tap holds the floor for a moment. */
    say(text, hold = 0) {
      if (this.t < this.held) {
        this.next = text;
        return;
      }
      this.next = null;
      this.held = this.t + hold;
      this.host.say(text);
      if (hold) this.wait(hold).then(() => this.next && this.t >= this.held && this.say(this.next));
    }
    /** What a part was given and what it gave back, for the open view and the record. */
    step(part, given, gave) {
      const entry = { part: this.def.names[part] ?? part, given, gave, id: part };
      this.past.push(entry);
      if (this.past.length > 60) this.past.shift();
      this.host.step(entry);
    }

    /** Three tries drawn as they happen: each failure is marked, and the wait before the next one runs down. */
    tries(x, y) {
      const g = draw("g", { class: "arch-tries", opacity: 0 }, this.top);
      put(g, x, y);
      draw("rect", { class: "back", x: -5, y: -5, width: 76, height: 37 }, g);
      const box = [0, 1, 2].map((i) => {
        const b = draw("g", { class: "arch-try" }, g);
        put(b, i * 23, 0);
        draw("rect", { width: 20, height: 20 }, b);
        draw("text", { x: 10, y: 15.2 }, b, i + 1);
        return b;
      });
      const bar = draw("rect", { class: "bar", y: 24, width: 66, height: 3 }, g);
      return {
        show: () => g.setAttribute("opacity", 1),
        mark: (n, state) => box[n - 1].setAttribute("class", `arch-try ${state}`),
        rest: (k) => bar.setAttribute("width", 66 * k),
        end: () => g.remove(),
      };
    }
    /**
     * Reaches a part: `go` is the journey there. If the part is down it is tried three times with a longer wait each
     * time, and picked up at once if it is mended while waiting. True if it answered.
     */
    async reach(
      id,
      go,
      { x, y, back, name = this.def.names[id], wait = 900, dead = () => !this.up(id) } = {},
    ) {
      let marks = null;
      const p = this.parts[id];
      for (let n = 1; n <= 3; n++) {
        if (marks) marks.mark(n, "now");
        await go(n);
        if (!dead()) {
          if (marks) {
            marks.mark(n, "good");
            this.say(`${name} answered on try ${n}.`);
            const m = marks;
            this.wait(900).then(() => m.end());
          }
          return true;
        }
        const at = typeof y === "function" ? y() : (y ?? p.y + p.h / 2 - 12);
        marks ??= this.tries(x ?? p.x + p.w / 2 - 33, at);
        marks.show();
        marks.mark(n, "bad");
        this.say(`${name}: no answer. Try ${n} of 3.`);
        this.step(id, `Try ${n}`, "No answer");
        await back?.(n);
        const rest = n < 3 ? wait * 2 ** (n - 1) : 700;
        const from = this.t;
        await this.until(() => {
          marks.rest(1 - clamp((this.t - from) / rest));
          return this.t - from >= rest || !dead();
        });
      }
      marks.end();
      return false;
    }
  }

  /* ---------------------------------------------------------------- Orders: an agent and the tools plugged into it */
  const PRICE = 42000;
  const RIDER = 3500;
  const LIMIT = 200000;
  const VASE = "M-4-34h8v5c5 3 8 9 8 15 0 7-4 11-6 14h-12c-2-3-6-7-6-14 0-6 3-12 8-15z";
  const EARS = "M-4-31c-8-1-10 5-7 12M4-31c8-1 10 5 7 12";
  const BIKE = "M-20 0c2-8 8-13 16-13h7l5 9h8L10-24h7M-2-14c-1-8 0-14 4-18l9 9";
  const vases = (n) => `${n} ${n === 1 ? "vase" : "vases"}`;

  const orders = {
    id: "orders",
    title: "Orders",
    sub: "An agent that runs a shop’s orders",
    note: "Little Sunday is a made-up shop. The agent, its tools and its limits are what we set up for a business.",
    alt: "An ordering agent with its inbox, stock, payments, riders, order book and the owner plugged into it",
    names: {
      inbox: "Inbox",
      agent: "Agent",
      stock: "Stock",
      pay: "Payments",
      riders: "Riders",
      owner: "Owner",
      book: "Order book",
    },
    lines: {
      inbox: [
        "Inbox unplugged. WhatsApp keeps the messages.",
        "Inbox back. The waiting messages come in.",
      ],
      agent: [
        "The agent has stopped. Orders wait in the inbox.",
        "The agent is back, at the step it left.",
      ],
      stock: ["Stock unplugged.", "Stock plugged in again."],
      pay: ["Payments unplugged.", "Payments back. Held orders get paid."],
      riders: ["Riders unplugged.", "Riders back."],
      owner: ["The owner’s phone is off.", "The owner is back."],
      book: ["Order book unplugged. Nothing is promised unwritten.", "Order book back."],
    },

    build(s) {
      const { svg } = s;
      const lines = draw("g", {}, svg);
      s.cables = {};
      const cable = (id, a, dirA, b, turn, drop, reach = 46) => {
        const path = draw("path", { class: "o-cable" }, lines);
        const plug = draw("g", { class: "o-plug" }, svg);
        draw("rect", { x: -13, y: -6, width: 13, height: 12, rx: 2 }, plug);
        draw("path", { d: "M0-3h6M0 3h6" }, plug);
        const c = { path, k: 0 };
        c.set = (k) => {
          c.k = k;
          const x = b[0] + drop[0] * k;
          const y = b[1] + drop[1] * k;
          const angle = mix(turn, 90, k);
          const r = (angle * Math.PI) / 180;
          const tail = [x - Math.cos(r) * (13 + reach), y - Math.sin(r) * (13 + reach)];
          const end = [x - Math.cos(r) * 13, y - Math.sin(r) * 13];
          const lead = [a[0] + dirA[0] * reach, a[1] + dirA[1] * reach + 26 * k];
          path.setAttribute("d", `M${a}C${lead} ${tail} ${end}`);
          put(plug, x, y, `rotate(${angle})`);
        };
        c.set(0);
        s.cables[id] = c;
      };

      // inbox: messages wait here in the order they came
      const inbox = s.part("inbox", 8, 112, 146, 230);
      draw("text", { class: "nm", x: 14, y: 128 }, inbox, "Inbox");
      draw("path", { class: "ln", d: "M14 140v196h134V140" }, inbox);
      s.away = draw("text", { class: "sm warn", x: 14, y: 358 }, inbox, "");
      s.pile = draw("g", {}, svg);
      s.more = draw("text", { class: "sm", x: 81, y: 328, "text-anchor": "middle" }, inbox, "");

      // the agent: everything it knows about the order in hand is on its face
      const agent = s.part("agent", 226, 122, 134, 220);
      draw("rect", { class: "o-agent", x: 226, y: 122, width: 134, height: 220, rx: 5 }, agent);
      draw("text", { class: "nm on", x: 240, y: 148 }, agent, "Agent");
      draw("path", { class: "o-rule", d: "M240 159h106" }, agent);
      s.face = [0, 1, 2, 3].map((i) =>
        draw("text", { class: "md on", x: 240, y: 187 + i * 27 }, agent, ""),
      );
      draw("path", { class: "o-rule", d: "M240 290h106" }, agent);
      s.doing = draw("text", { class: "sm on dim", x: 240, y: 317 }, agent, "Waiting");

      // stock: the shelf holds the real count
      const stock = s.part("stock", 412, 6, 182, 130);
      draw("text", { class: "nm", x: 418, y: 24 }, stock, "Stock");
      s.count = draw("text", { class: "sm", x: 588, y: 24, "text-anchor": "end" }, stock, "");
      draw("path", { class: "ln", d: "M418 78h170M418 130h170M418 34v96M588 34v96" }, stock);
      s.shelf = Array.from({ length: 12 }, (_, i) => {
        const v = draw("g", { class: "o-vase" }, stock);
        draw("path", { d: EARS, class: "ear" }, v);
        draw("path", { d: VASE }, v);
        put(v, 435 + (i % 6) * 27.2, i < 6 ? 77 : 129);
        return v;
      });
      s.have = 12;

      // payments: the slip comes out when the money is in
      const pay = s.part("pay", 446, 166, 148, 124);
      s.slip = draw("g", { class: "o-slip" }, pay);
      draw("rect", { x: 484, y: 0, width: 84, height: 60 }, s.slip);
      s.slipText = draw(
        "text",
        { class: "sm", x: 526, y: 24, "text-anchor": "middle" },
        s.slip,
        "",
      );
      put(s.slip, 0, 214);
      draw("rect", { class: "o-reader", x: 470, y: 208, width: 112, height: 78, rx: 5 }, pay);
      draw("path", { class: "ln", d: "M480 208h92" }, pay);
      draw("text", { class: "nm", x: 526, y: 240, "text-anchor": "middle" }, pay, "Payments");
      draw(
        "path",
        {
          class: "o-keys",
          d: "M494 256h18M517 256h18M540 256h18M494 270h18M517 270h18M540 270h18",
        },
        pay,
      );

      // riders: the second goes when the first doesn't answer
      const riders = s.part("riders", 412, 326, 182, 138);
      draw("text", { class: "nm", x: 418, y: 346 }, riders, "Riders");
      draw("path", { class: "ln", d: "M418 402h170M418 456h170" }, riders);
      s.bikes = [0, 1].map((i) => {
        const b = draw("g", { class: "o-bike" }, riders);
        draw("path", { d: BIKE }, b);
        draw("circle", { cx: -20, cy: 0, r: 8 }, b);
        draw("circle", { cx: 17, cy: 0, r: 8 }, b);
        draw("circle", { class: "fill", cx: 4, cy: -38.5, r: 5 }, b);
        draw("rect", { class: "box", x: -28, y: -34, width: 17, height: 17 }, b);
        b.home = [452, i ? 447 : 393];
        put(b, ...b.home);
        return b;
      });

      // the owner: only asked when it's their call
      const owner = s.part("owner", 206, 4, 174, 88);
      draw("rect", { class: "o-phone", x: 206, y: 4, width: 174, height: 88, rx: 9 }, owner);
      s.ownerText = draw(
        "text",
        { class: "nm", x: 293, y: 45, "text-anchor": "middle" },
        owner,
        "Owner",
      );
      s.ownerRule = draw(
        "text",
        { class: "sm quiet", x: 293, y: 68, "text-anchor": "middle" },
        owner,
        `Asked above ${naira(LIMIT)}`,
      );
      s.ask = draw("g", { opacity: 0, class: "arch-ask" }, svg);
      s.choice = null;
      ["Yes", "No"].forEach((word, i) => {
        const b = draw(
          "g",
          { class: `arch-say${i ? " no" : ""}`, role: "button", tabindex: -1 },
          s.ask,
        );
        b.setAttribute("aria-label", i ? "Say no to this order" : "Say yes to this order");
        draw("rect", { x: 216 + i * 80, y: 44, width: 74, height: 40, rx: 4 }, b);
        draw("text", { class: "md", x: 253 + i * 80, y: 70, "text-anchor": "middle" }, b, word);
        const press = (e) => {
          if (e.key && e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (s.asking) s.choice = !i;
        };
        b.addEventListener("click", press);
        b.addEventListener("keydown", press);
      });

      // the order book: prices come from here, and every step is written here
      const book = s.part("book", 8, 372, 206, 92);
      draw("path", { class: "ln", d: "M14 398h194v60H14z" }, book);
      draw("text", { class: "nm", x: 14, y: 390 }, book, "Order book");
      s.rows = [0, 1].map((i) => draw("text", { class: "sm", x: 23, y: 420 + i * 25 }, book, ""));
      draw("path", { class: "o-keys", d: "M22 428h178" }, book);

      s.heldLabel = draw("text", { class: "nm", x: 272, y: 390, opacity: 0 }, svg, "Held");
      s.heldRow = draw("g", {}, svg);

      cable("inbox", [226, 214], [-1, 0], [154, 214], 180, [22, 58], 26);
      cable("stock", [360, 158], [1, 0], [412, 92], 0, [-14, 56], 20);
      cable("pay", [360, 232], [1, 0], [464, 246], 0, [-50, 44], 34);
      cable("riders", [360, 306], [1, 0], [412, 392], 0, [-14, 44], 20);
      cable("owner", [293, 122], [0, -1], [293, 98], -90, [30, 16], 4);
      cable("book", [250, 342], [0, 1], [214, 428], 180, [22, 24], 22);
      s.bit = draw(
        "rect",
        { class: "o-bit", x: -7, y: -7, width: 14, height: 14, opacity: 0 },
        svg,
      );
    },

    touched(s, id, off) {
      const c = s.cables[id];
      if (!c) return;
      const from = c.k;
      s.tween(off ? 620 : 300, (k) => c.set(mix(from, off ? 1 : 0, k)), out);
    },

    run(s) {
      const queue = [];
      const parked = [];
      let outside = 0;
      let number = 0;
      const asks = [3, 6, 2, 1, 5, 4];
      s.hurry = () => queue.length > 3 && s.up("agent");

      const bubble = (o) => {
        const g = draw("g", { class: "o-note" }, s.pile);
        draw("path", { d: "M0 0h118v30H14L0 38z" }, g);
        draw("text", { class: "sm", x: 11, y: 20.5 }, g, vases(o.qty));
        return g;
      };
      const settle = () => {
        queue.forEach((o, i) => {
          const x = o.x ?? -130;
          const y = o.y ?? 150;
          const to = 150 + Math.min(i, 4) * 42;
          s.tween(420, (k) => put(o.el, (o.x = mix(x, 22, k)), (o.y = mix(y, to, k))), out);
          o.el.setAttribute("opacity", i > 3 ? 0 : 1);
        });
        s.more.textContent = queue.length > 4 ? `and ${queue.length - 4} more` : "";
      };
      const arrive = () => {
        const o = { qty: asks[number % asks.length], id: ++number };
        o.el = bubble(o);
        queue.push(o);
        settle();
      };
      arrive();
      (async () => {
        for (;;) {
          if (queue.length + outside < 9) {
            if (s.up("inbox")) arrive();
            else {
              outside++;
              s.away.textContent = `${outside} waiting on WhatsApp`;
            }
          }
          const from = s.t;
          await s.until(() => s.t - from > 8200 || (outside && s.up("inbox")));
          while (outside && s.up("inbox")) {
            outside--;
            s.away.textContent = "";
            arrive();
            await s.wait(260);
          }
        }
      })();

      const face = (i, text) => (s.face[i].textContent = text);
      const doing = (text) => (s.doing.textContent = text);
      /** The agent itself: if it stops it is restarted three times, and carries on from the same step. */
      const alive = async () => {
        if (s.up("agent")) return;
        doing("Stopped");
        const ok = await s.reach("agent", () => s.wait(420), {
          x: 260,
          y: 252,
          name: "Agent restart",
        });
        if (!ok) {
          s.say("Three restarts failed. The owner is told. No order is lost.");
          s.step("agent", "Three restarts", "Owner told. Orders stay in the inbox");
          await s.until(() => s.up("agent"));
        }
        doing("Back");
      };
      const send = async (id, back = false) => {
        s.bit.setAttribute("opacity", 1);
        s.bit.classList.toggle("back", back);
        await s.ride(s.bit, s.cables[id].path, 520, back ? 1 : 0, back ? 0 : 1);
        s.bit.setAttribute("opacity", 0);
      };
      const tool = async (id, opts) => {
        await alive();
        return s.reach(id, () => send(id), { back: () => send(id, true), ...opts });
      };
      const write = (text) => {
        s.rows[0].textContent = s.rows[1].textContent;
        s.rows[1].textContent = text;
      };
      const showStock = () => {
        s.count.textContent = `${s.have} left`;
        s.shelf.forEach((v, i) => v.setAttribute("opacity", i < s.have || v.keep ? 1 : 0));
      };
      showStock();
      const ownerAsks = async (text, given) => {
        s.ownerText.textContent = text;
        s.ownerText.setAttribute("y", 32);
        s.ownerRule.setAttribute("opacity", 0);
        s.asking = true;
        s.choice = null;
        s.ask.setAttribute("opacity", 1);
        s.ask.classList.add("on");
        s.ask.querySelectorAll("g").forEach((b) => b.setAttribute("tabindex", 0));
        const from = s.t;
        await s.until(() => s.choice !== null || s.t - from > 5200 || !s.up("owner"));
        const answer = s.choice ?? (s.up("owner") ? true : null);
        s.asking = false;
        s.ask.setAttribute("opacity", 0);
        s.ask.classList.remove("on");
        s.ask.querySelectorAll("g").forEach((b) => b.setAttribute("tabindex", -1));
        s.ownerText.textContent = answer === null ? "Owner" : answer ? "Yes" : "No";
        s.ownerText.setAttribute("y", 54);
        s.wait(1200).then(() => {
          if (s.asking) return;
          s.ownerText.textContent = "Owner";
          s.ownerText.setAttribute("y", 45);
          s.ownerRule.setAttribute("opacity", 1);
        });
        if (answer !== null) s.step("owner", given, answer ? "Yes" : "No");
        return answer;
      };
      /** Nothing goes ahead without the owner's word: if they can't be reached the order waits. */
      const permission = async (text, given) => {
        for (;;) {
          const ok = await tool("owner", { x: 392, y: 28 });
          if (ok) {
            const a = await ownerAsks(text, given);
            if (a !== null) return a;
          }
          s.say("No word from the owner, so it waits. Nothing is charged.");
          await s.until(() => s.up("owner"));
        }
      };

      const paid = async (o) => {
        o.total = o.total ?? o.qty * PRICE + RIDER;
        s.slipText.textContent = naira(o.total);
        await s.tween(700, (k) => put(s.slip, 0, mix(214, 166, k)), out);
        face(3, "Paid");
        s.step("pay", `${naira(o.total)} due`, "Paid, once");
        await s.wait(700);
        s.tween(400, (k) => put(s.slip, 0, mix(166, 214, k)));
        await send("pay", true);
      };
      const deliver = async (o) => {
        doing("Calling a rider");
        s.say("Calling the first rider.");
        let bike = s.bikes[0];
        let who = "First rider";
        if (!(await tool("riders", { name: "First rider", x: 500, y: 372 }))) {
          bike = s.bikes[1];
          who = "Second rider";
          s.say("Three calls, no answer. The second rider takes it.");
        }
        s.step("riders", `${vases(o.qty)}, Friday`, `${who} booked`);
        const goods = s.shelf.filter((v) => v.keep === o.id);
        goods.forEach((v) => (v.keep = 0));
        goods.forEach((v) => v.classList.remove("held"));
        showStock();
        s.tween(1300, (k) => put(bike, mix(bike.home[0], 660, k * k), bike.home[1]), flat).then(
          async () => {
            await s.wait(900);
            s.tween(900, (k) => put(bike, mix(380, bike.home[0], k), bike.home[1]), out);
          },
        );
        await s.wait(700);
      };
      const reply = async (text) => {
        const g = draw("g", { class: "o-note sent" }, s.pile);
        draw("path", { d: "M0 0h118v38l-14-8H0z" }, g);
        draw("text", { class: "sm on", x: 11, y: 20.5 }, g, text);
        await s.tween(1000, (k) => put(g, mix(226, -140, k), 262), io);
        g.remove();
      };
      const finish = async (o) => {
        doing("Writing it up");
        if (!(await tool("book", { x: 222, y: 408 }))) {
          s.say("It can’t be written down, so nothing new is promised.");
          await s.until(() => s.up("book"));
        }
        write(`${vases(o.qty)}, paid, Friday`);
        s.step("book", "Finished order", "Written, with every step and time");
        doing("Replying");
        s.say("Paid and booked. The customer is told.");
        await reply("See you Friday");
      };
      const drawHeld = () => {
        s.heldRow.replaceChildren();
        s.heldLabel.setAttribute("opacity", parked.length ? 1 : 0);
        parked.slice(0, 3).forEach((o, i) => {
          const g = draw("g", { class: "o-held" }, s.heldRow);
          draw("rect", { x: 272 + i * 46, y: 398, width: 40, height: 60 }, g);
          draw("path", { d: VASE, transform: `translate(${292 + i * 46} 436) scale(.72)` }, g);
          draw("text", { class: "sm", x: 292 + i * 46, y: 453, "text-anchor": "middle" }, g, o.qty);
        });
      };

      (async () => {
        for (;;) {
          [0, 1, 2, 3].forEach((i) => face(i, ""));
          doing("Waiting");
          // orders held for payment go first, as soon as payments answer
          if (parked.length && s.up("pay") && s.up("agent")) {
            const o = parked.shift();
            drawHeld();
            face(0, vases(o.qty));
            face(2, naira(o.total));
            s.say(
              `Payments are back. The held ${o.qty === 1 ? "vase gets" : "vases get"} paid, once.`,
            );
            if (await tool("pay", { x: 476, y: 176 })) {
              await paid(o);
              await deliver(o);
              await finish(o);
            } else {
              parked.unshift(o);
              drawHeld();
            }
            continue;
          }
          await s.until(
            () =>
              (queue.length && s.up("inbox")) || (parked.length && s.up("pay")) || !s.up("agent"),
          );
          await alive();
          if (!queue.length || !s.up("inbox") || (parked.length && s.up("pay"))) continue;

          const o = queue.shift();
          s.say(`A customer wants ${vases(o.qty)} by Friday.`);
          await s.tween(620, (k) =>
            put(o.el, mix(o.x, 218, k), mix(o.y, 196, k), `scale(${mix(1, 0.3, k)})`),
          );
          o.el.remove();
          settle();
          face(0, vases(o.qty));
          face(1, "Friday");
          doing("Reading");
          s.step(
            "agent",
            `“Can I get ${vases(o.qty)}, delivered on Friday?”`,
            `${o.qty}, two-handled vase, Friday`,
          );
          await s.wait(700);

          doing("Asking stock");
          s.say(`Is there stock for ${o.qty}?`);
          if (await tool("stock", { x: 470, y: 70 })) {
            if (s.have < o.qty) {
              s.say(
                `${s.have ? `Only ${s.have}` : "None"} left on the shelf. More come up from the store.`,
              );
              await s.wait(900);
              s.have = 12;
              showStock();
            }
            s.step(
              "stock",
              `Any ${o.qty} free?`,
              `Yes. ${o.qty} set aside, ${s.have - o.qty} left`,
            );
          } else {
            s.say("Stock never answered, so it asks the owner to look.");
            const a = await permission(
              `Got ${o.qty}?`,
              `Stock is down. Do we have ${vases(o.qty)}?`,
            );
            if (!a) {
              s.say("None to sell. The customer is told, and nothing is charged.");
              await reply("Sorry, none");
              continue;
            }
            s.have = Math.max(o.qty, s.have);
          }
          for (let i = 0; i < o.qty; i++) {
            s.have--;
            const v = s.shelf[s.have];
            if (v) {
              v.keep = o.id;
              v.classList.add("held");
            }
            s.count.textContent = `${s.have} left`;
            await s.wait(110);
          }
          await send("stock", true);

          doing("Pricing");
          if (!(await tool("book", { x: 222, y: 408 }))) {
            s.say("No price list, and it never guesses. The order waits.");
            await s.until(() => s.up("book"));
          }
          await send("book", true);
          o.total = o.qty * PRICE + RIDER;
          face(2, naira(o.total));
          s.say(`${naira(o.total)}, from the price list.`);
          s.step("book", `Price of ${vases(o.qty)} and a rider`, naira(o.total));
          await s.wait(800);

          if (o.total > LIMIT) {
            doing("Asking owner");
            s.say(`Above ${naira(LIMIT)} it asks the owner first.`);
            const a = await permission(
              naira(o.total),
              `${vases(o.qty)} for ${naira(o.total)}. Go ahead?`,
            );
            if (!a) {
              s.say("The owner said no. Nothing is charged.");
              s.shelf.forEach((v) => {
                if (v.keep === o.id) {
                  v.keep = 0;
                  v.classList.remove("held");
                  s.have++;
                }
              });
              showStock();
              await reply("Not this time");
              continue;
            }
            s.say("The owner said yes.");
          }

          await alive();
          doing("Taking payment");
          s.say("The customer gets a link and pays.");
          if (!(await tool("pay", { x: 476, y: 176 }))) {
            parked.push(o);
            drawHeld();
            s.say("Not paid, so it’s held. The next order carries on.");
            s.step("agent", "Payment failed three times", "Vases held. No rider booked");
            await s.wait(1000);
            continue;
          }
          await paid(o);
          await deliver(o);
          await finish(o);
        }
      })();
    },
  };

  /* ---------------------------------------------------------------- People: one building, one door, one set of records */
  const figure = (x, y, parent, cls = "p-figure") => {
    const g = draw("g", { class: cls }, parent);
    draw("circle", { cx: 0, cy: -27, r: 6.5 }, g);
    draw("path", { d: "M-12 0v-6c0-7 5-12 12-12s12 5 12 12v6z" }, g);
    put(g, x, y);
    return g;
  };

  const people = {
    id: "people",
    title: "People",
    sub: "An HR platform we built",
    note: "Drawn from an HR platform DZND built. The names, dates and numbers here are examples.",
    alt: "A building in section: staff phones outside, one front door, a manager’s floor, an HR floor, and the records and timed jobs below ground",
    names: {
      phones: "Phone signal",
      door: "Front door",
      rules: "Leave rules",
      manager: "Manager",
      next: "Next one up",
      hr: "HR",
      payroll: "Payroll",
      worker: "Timed jobs",
      data: "Records",
    },
    lines: {
      phones: [
        "No signal. Phones keep each clock-in, sealed.",
        "Signal back. The phones send what they kept.",
      ],
      door: ["The front door is shut. Everything waits on the phones.", "The door is open again."],
      rules: ["The leave rules can’t be read, so nothing is approved.", "The rules are back."],
      manager: ["The manager is away.", "The manager is back."],
      next: ["The next one up is away too.", "The next one up is back."],
      hr: ["HR is out. Requests wait on the landing.", "HR is back and works through the pile."],
      payroll: ["Payroll stops where it is.", "Payroll carries on from the same desk."],
      worker: [
        "The timed jobs have stopped. They pile up.",
        "The timed jobs are back and catching up.",
      ],
      data: ["The records are closed. Nothing can be half done.", "The records are open again."],
    },

    build(s) {
      const { svg } = s;
      // the ground, hatched the way a section is drawn
      const earth = draw("g", { class: "p-earth" }, svg);
      for (let x = -120; x < 176; x += 13) {
        const from = Math.max(x, 0);
        const to = Math.min(x + 132, 176);
        if (to > from)
          draw("path", { d: `M${from} ${322 + (from - x)}L${to} ${322 + (to - x)}` }, earth);
      }
      draw("path", { class: "p-ground", d: "M0 320h178" }, svg);

      // solid walls and floors, then the rooms cut out of them
      draw("path", { class: "p-solid", d: "M174 32H342V12H406V32H592V456H174Z" }, svg);
      const room = (id, x, y, w, h, label) => {
        const g = s.part(id, x, y, w, h);
        draw("rect", { class: "p-room", x, y, width: w, height: h }, g);
        draw("text", { class: "nm", x: x + 10, y: y + 23 }, g, label);
        return g;
      };
      const F = { hr: 126, man: 218, ground: 312, below: 448 };
      const hr = room("hr", 182, 40, 162, 86, "HR");
      const payroll = room("payroll", 404, 40, 180, 86, "Payroll");
      const manager = room("manager", 182, 133, 162, 85, "Manager");
      const next = room("next", 404, 133, 180, 85, "Next one up");
      const door = room("door", 182, 225, 162, 87, "Front door");
      const rules = room("rules", 404, 225, 180, 87, "Leave rules");
      const worker = room("worker", 182, 326, 162, 122, "Timed jobs");
      const data = room("data", 404, 326, 180, 122, "Records");

      // the lift is the only way between floors, so every request leaves the same trail
      draw("rect", { class: "p-shaft", x: 351, y: 20, width: 46, height: 428 }, svg);
      const gaps = [126, 218, 312, 448]
        .map((y) => `M342 ${y - 60}h10v60h-10zM396 ${y - 60}h10v60h-10z`)
        .join("");
      draw("path", { class: "p-room", d: gaps }, svg);
      s.rope = draw("path", { class: "p-rope", d: "M374 20V256" }, svg);
      s.lift = draw("rect", { class: "p-lift", x: 354, y: 0, width: 40, height: 56 }, svg);
      s.liftAt = F.ground;
      s.setLift = (y) => {
        s.liftAt = y;
        s.lift.setAttribute("y", y - 57);
        s.rope.setAttribute("d", `M374 20V${y - 57}`);
      };
      s.setLift(F.ground);

      // furniture
      const desk = (x, y, w, parent) =>
        draw(
          "path",
          {
            class: "ln",
            d: `M${x} ${y - 20}h${w}M${x + 5} ${y - 20}v20M${x + w - 5} ${y - 20}v20`,
          },
          parent,
        );
      figure(212, F.hr, hr);
      figure(246, F.hr, hr);
      desk(272, F.hr, 58, hr);
      figure(222, F.man, manager);
      desk(250, F.man, 64, manager);
      figure(546, F.man, next);
      desk(440, F.man, 72, next);
      s.desks = [0, 1, 2, 3].map((i) => figure(428 + i * 44, F.hr, payroll));
      s.pay = draw(
        "rect",
        { class: "p-paper alt", x: -7, y: -11, width: 14, height: 18, opacity: 0 },
        payroll,
      );
      draw("path", { class: "ln", d: "M228 312v-46M298 312v-46" }, door);
      s.gate = draw("path", { class: "p-gate", d: "M0 0h66" }, door);
      put(s.gate, 230, 286);
      s.checks = ["Days left", "Dates free"].map((text, i) => {
        const y = 275 + i * 24;
        const g = draw("g", {}, rules);
        draw("rect", { class: "p-box", x: 415, y: y - 12, width: 14, height: 14 }, g);
        const tick = draw("path", { class: "p-tick", d: `M418 ${y - 5}l4 4 7-9`, opacity: 0 }, g);
        draw("text", { class: "sm", x: 438, y: y + 1 }, g, text);
        return tick;
      });
      // the clock that sets off the timed jobs
      draw("circle", { class: "p-clock", cx: 306, cy: 404, r: 26 }, worker);
      s.hand = draw("path", { class: "ln", d: "M0 0V-18" }, worker);
      put(s.hand, 306, 404);
      s.jobs2 = draw("g", {}, worker);
      s.jobText = draw("text", { class: "sm", x: 192, y: 374 }, worker, "");
      // records: three drawers in one cabinet
      s.drawers = ["Leave", "Attendance", "Every change"].map((text, i) => {
        const g = draw("g", { class: "p-drawer" }, data);
        draw("rect", { x: 414, y: 357 + i * 29, width: 158, height: 27 }, g);
        draw("path", { d: `M550 ${370 + i * 29}h12` }, g);
        draw("text", { class: "sm", x: 424, y: 375.5 + i * 29 }, g, text);
        return g;
      });

      // staff outside
      const phones = s.part("phones", 8, 170, 150, 146);
      draw("rect", { class: "p-phone", x: 18, y: 196, width: 68, height: 116, rx: 9 }, phones);
      s.screen = draw("g", {}, phones);
      s.words = [0, 1].map((i) =>
        draw(
          "text",
          { class: "nm", x: 52, y: 243 + i * 23, "text-anchor": "middle" },
          s.screen,
          "",
        ),
      );
      s.waves = draw(
        "path",
        {
          class: "p-waves",
          d: "M40 186a18 18 0 0 1 24 0M33 178a29 29 0 0 1 38 0M26 170a40 40 0 0 1 52 0",
        },
        phones,
      );
      figure(118, 320, phones);
      figure(146, 320, phones);
      s.kept = draw("g", {}, svg);
      s.keptText = draw("text", { class: "sm warn", x: 98, y: 262 }, svg, "");
      s.pileHr = draw("g", {}, svg);
      s.papers = draw("g", {}, svg);
      s.floors = F;
    },

    run(s) {
      const F = s.floors;
      const paper = (cls = "p-paper") => {
        const g = draw("g", { class: cls }, s.papers);
        draw("rect", { x: -11, y: -30, width: 22, height: 28 }, g);
        draw("path", { d: "M-6-23h12M-6-17h12M-6-11h7" }, g);
        g.x = 52;
        g.y = 300;
        put(g, g.x, g.y);
        return g;
      };
      const move = (g, x, y, ms = 420, ease = io) => {
        const [a, b] = [g.x, g.y];
        return s.tween(ms, (k) => put(g, (g.x = mix(a, x, k)), (g.y = mix(b, y, k))), ease);
      };
      let busy = Promise.resolve();
      /** Lift rides are taken one at a time, whoever asks. */
      const lift = (g, floor, x) => {
        const go = busy.then(async () => {
          if (Math.abs(g.y - floor) < 1) return move(g, x, floor, 520);
          const from = s.liftAt;
          if (Math.abs(from - g.y) > 1)
            await s.tween(300 + Math.abs(from - g.y) * 1.6, (k) => s.setLift(mix(from, g.y, k)));
          await move(g, 374, g.y, 330);
          const start = g.y;
          await s.tween(320 + Math.abs(start - floor) * 2.4, (k) => {
            const y = mix(start, floor, k);
            s.setLift(y);
            put(g, (g.x = 374), (g.y = y));
          });
          await move(g, x, floor, 330);
        });
        busy = go.catch(() => {});
        return go;
      };
      const words = (a, b) => {
        s.words[0].textContent = a;
        s.words[1].textContent = b;
      };
      const stamp = (g) => g.classList.add("ok");

      // drawers slide out when something is written
      const write = async (i) => {
        const d = s.drawers[i];
        d.classList.add("lit");
        await s.tween(240, (k) => put(d, -8 * k, 0), out);
        await s.wait(260);
        await s.tween(240, (k) => put(d, -8 * (1 - k), 0));
        d.classList.remove("lit");
      };

      // clock-ins: small and steady, kept on the phone whenever they can't get in
      let kept = 0;
      const keep = (n) => {
        kept = n;
        s.kept.replaceChildren();
        for (let i = 0; i < Math.min(kept, 8); i++)
          draw(
            "rect",
            {
              class: "p-mark",
              x: 98 + (i % 4) * 14,
              y: 270 - (i >> 2) * -14,
              width: 10,
              height: 10,
            },
            s.kept,
          );
        s.keptText.textContent = kept ? `${kept} kept` : "";
      };
      const clockIn = async () => {
        const m = draw("rect", { class: "p-mark", x: -5, y: -5, width: 10, height: 10 }, s.papers);
        await s.tween(620, (k) => put(m, mix(132, 330, k), 304), flat);
        await s.tween(260, (k) => put(m, mix(330, 374, k), 304), flat);
        await s.tween(420, (k) => put(m, 374, mix(304, 399, k)), flat);
        await s.tween(260, (k) => put(m, mix(374, 414, k), 399), flat);
        m.remove();
        write(1);
      };
      const canSend = () => s.up("phones") && s.up("door") && s.up("data");
      (async () => {
        for (;;) {
          await s.wait(4300);
          if (canSend()) clockIn();
          else keep(Math.min(kept + 1, 99));
        }
      })();
      (async () => {
        for (;;) {
          await s.until(() => kept && canSend());
          await s.wait(700);
          s.say("The clock-ins go in with their real times.");
          s.step(
            "phones",
            `${kept} clock-ins kept with no signal`,
            "Checked and counted once each",
          );
          while (kept && canSend()) {
            keep(kept - 1);
            clockIn();
            await s.wait(230);
          }
        }
      })();

      // payroll: four people in a row, and nobody does two of the steps
      (async () => {
        const did = ["entered", "checked", "approved", "paid"];
        for (;;) {
          await s.wait(5200);
          s.pay.setAttribute("opacity", 1);
          put(s.pay, 428, 80);
          for (let i = 0; i < 4; i++) {
            if (i)
              await s.tween(460, (k) =>
                put(
                  s.pay,
                  mix(428 + (i - 1) * 44, 428 + i * 44, k),
                  80 - 7 * Math.sin(k * Math.PI),
                ),
              );
            await s.until(() => s.up("payroll"));
            s.desks[i].classList.add("lit");
            await s.wait(1100);
            s.desks[i].classList.remove("lit");
          }
          s.step("payroll", "The month’s pay", `${did.join(", ")} by four people`);
          await s.fade(s.pay, 0);
        }
      })();

      // timed jobs: the clock comes round and the late things are chased
      let round = 0;
      let jobs = 0;
      const showJobs = () => {
        s.jobs2.replaceChildren();
        for (let i = 0; i < Math.min(jobs, 8); i++)
          draw(
            "rect",
            {
              class: "p-job",
              x: 192 + (i % 4) * 18,
              y: 388 + (i >> 2) * 18,
              width: 13,
              height: 13,
            },
            s.jobs2,
          );
        s.jobText.textContent = jobs ? `${jobs} waiting` : "";
      };
      s.each((t, dt) => {
        if (s.up("worker")) round += dt / 6000;
        put(s.hand, 306, 404, `rotate(${(round * 360) % 360})`);
      });
      (async () => {
        let seen = 0;
        for (;;) {
          await s.wait(1500);
          if (!s.up("worker")) {
            jobs = Math.min(jobs + 1, 12);
            showJobs();
            seen = Math.floor(round);
            continue;
          }
          while (jobs && s.up("worker")) {
            jobs--;
            showJobs();
            await s.wait(220);
          }
          if (Math.floor(round) > seen) {
            seen = Math.floor(round);
            s.jobText.textContent = "Checking";
            s.wait(900).then(() => !jobs && (s.jobText.textContent = ""));
          }
        }
      })();

      // more requests reach HR's landing while HR is out
      let pile = 0;
      const showPile = () => {
        s.pileHr.replaceChildren();
        for (let i = 0; i < Math.min(pile, 6); i++) {
          const g = draw("g", { class: "p-paper" }, s.pileHr);
          draw("rect", { x: -11, y: -30, width: 22, height: 28 }, g);
          put(g, 330 - i * 4, F.hr - 20 - i * 5);
        }
      };
      s.hurry = () => pile > 0 && s.up("hr");

      const inside = async (g) => {
        const ok = await s.reach("door", () => move(g, 214, F.ground, 760), {
          x: 226,
          y: 252,
          back: () => move(g, 176, F.ground, 260),
        });
        if (!ok) {
          s.say("Three tries. The phone keeps the request and sends it later.");
          await move(g, 100, F.ground, 400);
          await s.until(() => s.up("door"));
          s.say("Sent again under the same number, so it can’t count twice.");
          await move(g, 214, F.ground, 700);
        }
        s.say("One door. It checks who you are and what you may do.");
        await s.wait(500);
        await s.tween(260, (k) => put(s.gate, 230, 286, `scale(${1 - 0.92 * k} 1)`), out);
        s.step("door", "A request from a phone", "Known, and allowed to ask for leave");
        await move(g, 322, F.ground, 520);
        s.tween(260, (k) => put(s.gate, 230, 286, `scale(${0.08 + 0.92 * k} 1)`));
      };
      const checked = async (g, quick) => {
        s.checks.forEach((c) => c.setAttribute("opacity", 0));
        const ok = await s.reach("rules", () => (quick ? s.wait(260) : lift(g, F.ground, 566)), {
          x: 504,
          y: 232,
        });
        if (!ok) {
          s.say("It never guesses. The request waits for the rules.");
          await s.until(() => s.up("rules"));
        }
        for (const c of s.checks) {
          await s.wait(quick ? 160 : 420);
          c.setAttribute("opacity", 1);
        }
      };

      (async () => {
        const asks = [
          [5, 14, "Mon to Fri"],
          [3, 9, "Wed to Fri"],
          [2, 6, "Thu, Fri"],
        ];
        for (let n = 0; ; n++) {
          const [days, left, when] = asks[n % asks.length];
          const g = paper();
          words(`${days} days`, "off?");
          s.say(`Someone asks for ${days} days off, from a phone.`);
          await s.wait(1100);
          if (!s.up("phones")) {
            s.say("No signal, so the request waits on the phone.");
            await s.until(() => s.up("phones"));
          }
          await inside(g);

          s.say(`${left} days left, and the dates are free.`);
          await checked(g);
          s.step("rules", `${days} days, ${when}`, `Allowed. ${left} left, no clash`);
          await s.wait(500);

          // the person who approves is looked up when it matters, not written into the request
          let who = null;
          s.say("Up to the manager.");
          await lift(g, F.man, 300);
          if (s.up("manager")) who = "manager";
          else {
            s.say("Nobody there, so it goes one level up.");
            s.step("manager", `${days} days off`, "Away. Passed to the next one up");
            await s.wait(700);
            await move(g, 470, F.man, 900);
            if (s.up("next")) who = "next";
            else {
              s.say("Nobody there either. It goes straight to HR.");
              s.step("next", `${days} days off`, "Away. Passed to HR");
              await s.wait(700);
            }
          }
          if (who) {
            await s.wait(900);
            stamp(g);
            s.say(who === "manager" ? "The manager says yes." : "The next one up says yes.");
            s.step(who, `${days} days off, ${when}`, "Yes");
            await s.wait(500);
          }

          s.say("The rules are checked again before HR sees it.");
          checked(g, true);
          await lift(g, F.hr, 318);
          if (!s.up("hr")) {
            s.say("HR is out, so it waits here with the others.");
            pile = 1;
            showPile();
            let from = s.t;
            let told = 0;
            await s.until(() => {
              if (s.up("hr")) return true;
              if (s.t - from > 2600) {
                from = s.t;
                pile = Math.min(pile + 1, 6);
                showPile();
                if (s.up("worker") && told < 1) {
                  told = 1;
                  s.say("A timed job sends HR a reminder.");
                  s.step("worker", "Requests with no answer", "HR reminded");
                }
              }
              return false;
            });
            while (pile) {
              await s.wait(420);
              pile--;
              showPile();
            }
          }
          await move(g, 288, F.hr - 20, 380);
          await s.wait(700);
          stamp(g);
          s.say("HR says yes. It’s never the same person twice.");
          s.step("hr", `${days} days off, ${who ? "manager agreed" : "no manager free"}`, "Yes");
          await move(g, 318, F.hr, 380);

          // the approval and the balance are one act: if the records can't take both, neither happens
          const ok = await s.reach("data", () => lift(g, F.below, 396), {
            x: 504,
            y: 334,
            wait: 1100,
            back: () => s.wait(200),
          });
          if (!ok) {
            s.say("Not written, so not approved. It’s both or neither.");
            await s.until(() => s.up("data"));
          }
          s.say(`Approved and ${days} days taken off, in one go.`);
          write(0);
          await write(2);
          s.step(
            "data",
            `Approve, and take ${days} from ${left}`,
            `Both written. ${left - days} left`,
          );
          await s.fade(g, 0, 200);
          g.remove();
          words("Yes", `${left - days} left`);
          s.say(`The phone says yes, with ${left - days} days left.`);
          await s.wait(2600);
        }
      })();
    },
  };

  /* ---------------------------------------------------------------- Country: one health record, in every government clinic */
  const NIGERIA =
    "M20.1 46.2L20.4 41.9L21.1 29.4L30.1 19.6L30.9 9.8L38.6 5.2L59.1 1.4L76.3 6.6L87.8 19.6L105.8 12.4L117.5 18L128.5 22.6L141.5 23.5L152.3 14.3L163.5 11.8L179 12L199.9 18.2L208 10L217.2 4.9L222.9 5.1L232.1 17.9L234.4 32.1L244.3 36.1L243.1 49.9L230.4 54.8L221.5 68.2L214.8 83.2L214.5 90.3L207.6 93.7L206 106.4L197.8 109.5L194.4 122.5L185 137.1L187.9 140.4L177.6 153.6L172 153.8L166.7 143.6L161.5 139.8L159.9 145L152.7 142.3L138.2 156L126.6 166.1L125.5 180.2L120.1 189.5L112.9 183.6L116.5 190.7L103.3 193.8L89.6 195.8L74.3 198L67.7 197.1L60.1 190.1L55.6 176.2L52.4 172.1L50.4 169L43.5 160.1L36.5 155.6L15.9 154.8L2.1 155.4L2.7 140.5L2.4 130.4L1.4 124.1L2.9 111.8L3.4 100.3L9.6 99.5L14.8 88.1L21.6 78L25 68.7L22.7 58.2L17.6 51.9Z";
  /* Where the 36 state capitals and Abuja sit, in degrees east and north. */
  const PLACES = [
    [7.49, 9.06],
    [3.35, 7.15],
    [3.35, 6.6],
    [3.9, 7.38],
    [4.56, 7.77],
    [5.19, 7.25],
    [5.22, 7.62],
    [5.63, 6.34],
    [6.73, 6.2],
    [7.07, 6.21],
    [7.5, 6.44],
    [8.1, 6.32],
    [7.49, 5.53],
    [7.03, 5.48],
    [7.03, 4.82],
    [6.26, 4.93],
    [7.93, 5.04],
    [8.33, 4.96],
    [8.53, 7.73],
    [6.74, 7.8],
    [4.55, 8.5],
    [8.52, 8.49],
    [6.55, 9.61],
    [8.89, 9.9],
    [7.44, 10.52],
    [8.52, 12],
    [7.6, 12.99],
    [9.34, 11.76],
    [6.66, 12.17],
    [5.24, 13.06],
    [4.2, 12.45],
    [9.84, 10.31],
    [11.17, 10.29],
    [11.96, 11.75],
    [13.16, 11.83],
    [12.46, 9.2],
    [11.36, 8.89],
  ];
  const CLINICS = [
    ["inec", "INEC", "clinic"],
    ["frsc", "FRSC", "clinic"],
    ["police", "Police", "hospital"],
    ["customs", "Customs", "hospital"],
    ["state", "State House", "clinic"],
    ["nis", "Immigration", "clinic"],
    ["fmc", "FMC Asaba", ""],
    ["national", "National", "Hospital"],
  ];
  const LAYERS = [
    ["who", "Who is it?", "Identity check"],
    ["may", "May they look?", "Access check"],
    ["store", "The records", "Records"],
  ];

  const country = {
    id: "country",
    title: "Country",
    sub: "Our proposal: one health record in every government clinic",
    note: "A DZND proposal for what could be built. No agency named here uses it, asked for it or endorses it. The patient is made up.",
    alt: "Eight government clinics joined by a ring to two matching record centres, with one patient’s record in the middle",
    names: {
      ...Object.fromEntries(CLINICS.map(([id, a, b]) => [id, `${a}${b ? ` ${b}` : ""}`])),
      ...Object.fromEntries(
        LAYERS.flatMap(([id, , t]) => [
          [`a-${id}`, `${t}, Abuja`],
          [`b-${id}`, `${t}, Lagos`],
        ]),
      ),
      north: "Upper link",
      south: "Lower link",
    },
    lines: {
      ...Object.fromEntries(
        CLINICS.map(([id, a, b]) => [
          id,
          [`${a}${b ? ` ${b}` : ""} loses power.`, `${a}${b ? ` ${b}` : ""} is open again.`],
        ]),
      ),
      ...Object.fromEntries(
        LAYERS.map(([id]) => [
          `a-${id}`,
          ["Part of Abuja goes down.", "Abuja is back, and takes what it missed from Lagos."],
        ]),
      ),
      ...Object.fromEntries(
        LAYERS.map(([id]) => [
          `b-${id}`,
          ["Part of Lagos goes down.", "Lagos is back, and takes what it missed from Abuja."],
        ]),
      ),
      north: ["Upper link cut. Traffic goes the other way round.", "Upper link mended."],
      south: ["Lower link cut. Traffic goes the other way round.", "Lower link mended."],
    },

    build(s) {
      const { svg } = s;
      // the ring: two ways round between any clinic and either centre
      const d =
        "M300 88H546a26 26 0 0 1 26 26V356a26 26 0 0 1-26 26H54a26 26 0 0 1-26-26V114a26 26 0 0 1 26-26Z";
      draw("path", { class: "c-ring", d }, svg);
      s.ring = draw("path", { class: "c-core", d }, svg);
      s.long = s.ring.getTotalLength();
      /** How far along the ring a point is: found by walking it once. */
      const mark = (x, y) => {
        let best = [0, 1e9];
        for (let l = 0; l < s.long; l += 2) {
          const p = s.ring.getPointAtLength(l);
          const far = Math.hypot(p.x - x, p.y - y);
          if (far < best[1]) best = [l, far];
        }
        return best[0];
      };
      const links = { north: [300, 88], south: [300, 382] };
      s.cuts = {};
      for (const id in links) {
        const [x, y] = links[id];
        s.cuts[id] = id === "north" ? 0 : mark(x, y);
        const g = s.part(id, x - 34, y - 23, 68, 46);
        draw("rect", { class: "c-link", x: x - 15, y: y - 8, width: 30, height: 16 }, g);
        draw("path", { class: "c-gap", d: `M${x - 11} ${y - 13}l7 26M${x + 4} ${y - 13}l7 26` }, g);
      }

      s.places = {};
      CLINICS.forEach(([id, a, b], i) => {
        const top = i < 4;
        const x = 3 + (i % 4) * 150.5;
        const y = top ? 4 : 412;
        const g = s.part(id, x, y, 142, 54);
        draw("path", { class: "ln", d: `M${x + 71} ${top ? 58 : 412}V${top ? 81 : 389}` }, g);
        draw("rect", { class: "c-window", x, y, width: 142, height: 54 }, g);
        draw("text", { class: "nm", x: x + 10, y: b ? y + 23 : y + 33 }, g, a);
        if (b) draw("text", { class: "sm", x: x + 10, y: y + 43 }, g, b);
        // the shutter that comes down when the clinic has no power
        const shut = draw("g", { class: "c-shut" }, g);
        draw("rect", { x, y, width: 142, height: 54 }, shut);
        draw("path", { d: [1, 2, 3, 4].map((n) => `M${x} ${y + n * 11}h142`).join("") }, shut);
        draw("text", { class: "nm", x: x + 71, y: y + 34, "text-anchor": "middle" }, shut, a);
        const late = draw(
          "text",
          { class: "sm c-late", x: x + 134, y: y + 43, "text-anchor": "end" },
          svg,
          "",
        );
        s.places[id] = {
          x: x + 71,
          y: top ? 58 : 412,
          on: mark(x + 71, top ? 88 : 382),
          late,
          kept: 0,
          name: this.names[id],
        };
      });

      // two centres, each with the same three layers and the same records
      s.nodes = {};
      for (const [key, name, x] of [
        ["a", "Abuja", 50],
        ["b", "Lagos", 450],
      ]) {
        draw("text", { class: "nm", x: x + 50, y: 122, "text-anchor": "middle" }, svg, name);
        const left = key === "a";
        draw("path", { class: "ln", d: left ? "M35 235H50" : "M565 235H550" }, svg);
        const boxes = LAYERS.map(([id, text], i) => {
          const y = 131 + i * 73;
          const g = s.part(`${key}-${id}`, x, y, 100, 66);
          const box = draw("rect", { class: "c-box", x, y, width: 100, height: 66 }, g);
          const cut = text.lastIndexOf(" ");
          draw(
            "text",
            { class: "nm", x: x + 50, y: y + 28, "text-anchor": "middle" },
            g,
            text.slice(0, cut),
          );
          draw(
            "text",
            { class: "nm", x: x + 50, y: y + 49, "text-anchor": "middle" },
            g,
            text.slice(cut + 1),
          );
          return box;
        });
        s.nodes[key] = {
          key,
          name,
          x: x + 50,
          on: mark(left ? 28 : 572, 235),
          boxes,
          behind: 0,
          door: left ? 28 : 572,
        };
      }

      // the map everyone's records come from, behind the one we are following
      s.map = draw("g", { opacity: 0 }, svg);
      const land = draw("g", { transform: "translate(165 118) scale(1.1 1.12)" }, s.map);
      draw("path", { class: "c-land", d: NIGERIA }, land);
      s.spots = PLACES.map(([lon, lat]) => {
        const x = (lon - 2.6) * 0.9877 * 20.5;
        const y = (13.95 - lat) * 20.5;
        return { x: 165 + x * 1.1, y: 118 + y * 1.12 };
      });
      s.visits = draw("g", {}, s.map);

      // one patient's record, with bars over whatever this person may not see
      s.sheet = draw("g", {}, svg);
      draw("rect", { class: "c-sheet", x: 172, y: 112, width: 256, height: 246 }, s.sheet);
      draw("rect", { class: "c-head", x: 172, y: 112, width: 256, height: 34 }, s.sheet);
      s.viewer = draw("text", { class: "nm on", x: 184, y: 136 }, s.sheet, "");
      s.rows = {};
      const row = (id, label, y, value) => {
        draw("text", { class: "sm quiet", x: 184, y }, s.sheet, label);
        const text = draw("text", { class: "nm", x: 278, y: y + 1 }, s.sheet, value);
        s.rows[id] = {
          text,
          bar: draw("rect", { class: "c-bar", x: 276, y: y - 16, width: 142, height: 22 }, s.sheet),
          k: 1,
        };
      };
      row("name", "Name", 170, "Yusuf, 41");
      row("blood", "Blood group", 198, "O positive");
      row("allergy", "Allergic to", 226, "Penicillin");
      row("pills", "Medicines", 254, "None");
      draw("path", { class: "c-rule", d: "M184 266h232" }, s.sheet);
      draw("text", { class: "sm quiet", x: 184, y: 286 }, s.sheet, "Blood");
      draw("text", { class: "sm quiet", x: 184, y: 303 }, s.sheet, "pressure");
      draw("path", { class: "c-limit", d: "M276 330h142" }, s.sheet);
      draw("text", { class: "sm quiet", x: 184, y: 335 }, s.sheet, "Under 140");
      s.trace = draw("g", {}, s.sheet);
      s.rows.pressure = {
        bar: draw("rect", { class: "c-bar", x: 276, y: 272, width: 142, height: 78 }, s.sheet),
        k: 1,
      };
      s.stamp = draw("g", { opacity: 0 }, svg);
      draw("rect", { class: "c-no", x: 214, y: 212, width: 172, height: 48 }, s.stamp);
      draw("text", { class: "md on", x: 300, y: 244, "text-anchor": "middle" }, s.stamp, "Refused");
      s.slips = draw("g", {}, svg);
    },

    run(s) {
      const { nodes, places } = s;
      const alive = (key) => LAYERS.every(([id]) => s.up(`${key}-${id}`));
      const cut = (from, to, way) => {
        // walks from one mark to another in one direction and looks for a cut link on the way
        const span = ((((to - from) * way) % s.long) + s.long) % s.long;
        const hit = Object.keys(s.cuts).some((id) => {
          if (s.up(id)) return false;
          const at = ((((s.cuts[id] - from) * way) % s.long) + s.long) % s.long;
          return at < span;
        });
        return { span, hit };
      };
      const route = (from, to) => {
        const ways = [1, -1].map((way) => ({ way, ...cut(from, to, way) })).filter((w) => !w.hit);
        return ways.sort((a, b) => a.span - b.span)[0] ?? null;
      };
      const slip = (cls) =>
        draw("rect", { class: `c-slip ${cls}`, x: -7, y: -7, width: 14, height: 14 }, s.slips);
      const along = async (el, from, to, speed = 0.62) => {
        const r = route(from, to);
        if (!r) return false;
        await s.tween(
          260 + r.span / speed,
          (k) => {
            const p = s.ring.getPointAtLength(
              (((from + r.way * r.span * k) % s.long) + s.long) % s.long,
            );
            put(el, p.x, p.y);
          },
          io,
        );
        return true;
      };
      const hop = (el, x1, y1, x2, y2, ms = 200) =>
        s.tween(ms, (k) => put(el, mix(x1, x2, k), mix(y1, y2, k)), flat);
      const ringY = (p) => (p.y < 200 ? 88 : 382);

      // other people's visits: always some, on the same ring, under the same rules
      let crowd = 1;
      const other = async () => {
        const open = CLINICS.filter(([id]) => s.up(id));
        if (!open.length) return;
        const p = places[open[Math.floor(Math.random() * open.length)][0]];
        const near = ["a", "b"].filter((k) => alive(k) && route(p.on, nodes[k].on));
        if (!near.length) {
          p.kept++;
          p.late.textContent = `${p.kept} kept`;
          return;
        }
        const n =
          nodes[
            near.sort((a, b) => route(p.on, nodes[a].on).span - route(p.on, nodes[b].on).span)[0]
          ];
        const el = slip("other");
        await hop(el, p.x, p.y, p.x, ringY(p));
        if (!(await along(el, p.on, n.on, 0.5))) return el.remove();
        const twin = nodes[n.key === "a" ? "b" : "a"];
        if (!alive(twin.key)) twin.behind++;
        await s.wait(200);
        el.classList.add("answer");
        await along(el, n.on, p.on, 0.5);
        await hop(el, p.x, ringY(p), p.x, p.y);
        el.remove();
      };
      (async () => {
        for (;;) {
          await s.wait(1900 / crowd);
          other();
        }
      })();
      // whatever a clinic wrote down alone goes in once there is a way through; entries are added, never overwritten
      (async () => {
        for (;;) {
          await s.wait(260);
          for (const [id] of CLINICS) {
            const p = places[id];
            if (!p.kept || !s.up(id)) continue;
            const n = Object.values(nodes).find((x) => alive(x.key) && route(p.on, x.on));
            if (!n) continue;
            p.kept--;
            p.late.textContent = p.kept ? `${p.kept} kept` : "";
            const el = slip("other");
            hop(el, p.x, p.y, p.x, ringY(p)).then(async () => {
              await along(el, p.on, n.on, 0.8);
              el.remove();
            });
          }
        }
      })();
      // a centre that was down takes what it missed from its twin
      (async () => {
        for (;;) {
          await s.wait(200);
          for (const n of Object.values(nodes)) {
            const twin = nodes[n.key === "a" ? "b" : "a"];
            if (n.behind && alive(n.key) && alive(twin.key)) {
              const missed = n.behind;
              n.behind = 0;
              s.step(
                `${n.key}-store`,
                `${missed} ${missed === 1 ? "entry" : "entries"} missed while down`,
                "Copied across. Both centres match",
              );
              for (let i = 0; i < Math.min(missed, 6); i++) {
                const el = slip("copy");
                along(el, twin.on, n.on, 0.8).then(() => el.remove());
                await s.wait(170);
              }
            }
          }
        }
      })();

      const see = (who, ids) => {
        s.viewer.textContent = who;
        return Promise.all(
          Object.entries(s.rows).map(([id, r]) => {
            const to = ids.includes(id) ? 0 : 1;
            const from = r.k;
            if (from === to) return null;
            const w = 142;
            return s.tween(420, (k) => {
              r.k = mix(from, to, k);
              r.bar.setAttribute("width", w * r.k);
            });
          }),
        );
      };
      const all = ["name", "blood", "allergy", "pills", "pressure"];
      const bp = [];
      const plot = () => {
        s.trace.replaceChildren();
        const y = (v) => 330 - (v - 140) * 1.5;
        const x = (i) => 292 + i * 36;
        if (bp.length > 1)
          draw(
            "path",
            { class: "c-line", d: `M${bp.map((v, i) => `${x(i)} ${y(v[0])}`).join("L")}` },
            s.trace,
          );
        bp.forEach((v, i) => {
          draw(
            "rect",
            { class: "c-dot", x: x(i) - 3.5, y: y(v[0]) - 3.5, width: 7, height: 7 },
            s.trace,
          );
          if (i === bp.length - 1)
            draw(
              "text",
              { class: "sm", x: Math.min(x(i) - 4, 372), y: y(v[0]) - 9 },
              s.trace,
              v.join("/"),
            );
        });
      };

      /** Gets a visit to a centre. Three tries at the nearest, then the other one, then the clinic carries on alone. */
      const ask = async (id, cls = "") => {
        const p = places[id];
        const el = slip(cls);
        put(el, p.x, p.y);
        await hop(el, p.x, p.y, p.x, ringY(p));
        const order = ["a", "b"].sort(
          (m, n) =>
            (route(p.on, nodes[m].on)?.span ?? 1e9) - (route(p.on, nodes[n].on)?.span ?? 1e9),
        );
        for (const key of order) {
          const n = nodes[key];
          const bad = () => LAYERS.map(([l]) => `${key}-${l}`).find((l) => !s.up(l));
          if (!route(p.on, n.on)) {
            s.say(`No way round to ${n.name}.`);
            await s.wait(900);
            continue;
          }
          const target = `${key}-store`;
          const ok = await s.reach(
            target,
            async (t) => void (t === 1 ? await along(el, p.on, n.on) : await s.wait(300)),
            {
              x: key === "a" ? 62 : 466,
              y: () =>
                152 +
                Math.max(
                  0,
                  LAYERS.findIndex(([l]) => `${key}-${l}` === bad()),
                ) *
                  73,
              name: n.name,
              dead: () => !!bad(),
            },
          );
          if (ok) return { el, n, p };
          const twin = nodes[key === "a" ? "b" : "a"];
          n.behind++;
          if (alive(twin.key) && route(n.on, twin.on)) {
            s.say(`${n.name} isn’t answering. ${twin.name} holds the same records.`);
            s.step(`${key}-store`, "Three tries", `No answer. Sent on to ${twin.name}`);
            await along(el, n.on, twin.on);
            return { el, n: twin, p };
          }
          await along(el, n.on, p.on);
        }
        el.remove();
        return null;
      };
      const layers = async (n, line = true) => {
        const text = [
          "His number and his fingerprint match one person.",
          "Each person sees only what their job needs.",
          "The record opens.",
        ];
        for (let i = 0; i < 3; i++) {
          n.boxes[i].classList.add("lit");
          if (line) s.say(text[i]);
          await s.wait(line ? 950 : 380);
          n.boxes[i].classList.remove("lit");
        }
      };
      const home = async ({ el, n, p }) => {
        el.classList.add("answer");
        await along(el, n.on, p.on);
        await hop(el, p.x, ringY(p), p.x, p.y);
        el.remove();
      };
      const lit = (id, on) => {
        s.parts[id].g.classList.toggle("c-here", on);
        places[id].late.classList.toggle("here", on);
      };
      /** The clinic he meant to go to, or another one if it has no power: the record is the same either way. */
      const choose = async (id, when) => {
        if (s.up(id)) return id;
        const spare = CLINICS.map((c) => c[0]).filter((c) => s.up(c));
        if (!spare.length) {
          s.say("Every clinic is dark. He waits.");
          await s.until(() => CLINICS.some((c) => s.up(c[0])));
          return choose(id, when);
        }
        const to = spare[(CLINICS.findIndex((c) => c[0] === id) + 3) % spare.length];
        s.say(`${places[id].name} has no power, so he goes to another.`);
        s.step(id, "Yusuf arrives", `No power. He goes to ${places[to].name}`);
        await s.wait(1700);
        return to;
      };
      /** With no centre in reach, care still goes ahead and the note follows later. */
      const alone = async (id) => {
        const p = places[id];
        s.say("No centre in reach. The doctor treats him anyway.");
        await see("No record in reach", []);
        s.step(id, "No answer from either centre", "Treated. Note kept at the clinic, sent later");
        p.kept++;
        p.late.textContent = `${p.kept} kept`;
        await s.wait(2600);
        s.say("The note is kept, and joins his record when it can.");
        await s.wait(1800);
      };
      const add = (text, id) => {
        s.rows[id].text.textContent = text;
        s.rows[id].text.classList.add("c-new");
        s.wait(1600).then(() => s.rows[id].text.classList.remove("c-new"));
      };
      const visit = async (want, when, story, how = `${when}Yusuf walks into the`) => {
        const id = await choose(want, when);
        const where = places[id].name;
        lit(id, true);
        s.say(`${id === "fmc" ? how.replace(/ the$/, "") : how} ${where}.`);
        s.step(
          id,
          how.includes("walks") ? "Yusuf, at the desk" : "Yusuf, unconscious",
          "The clinic asks for his record",
        );
        await s.wait(1300);
        const trip = await ask(id);
        if (!trip) await alone(id);
        else {
          await layers(trip.n);
          await home(trip);
          await story(where, trip.n.name);
        }
        lit(id, false);
        await see("Closed", []);
      };

      (async () => {
        for (;;) {
          bp.length = 0;
          plot();
          add("None", "pills");
          await see("Closed", []);
          await s.wait(500);

          await visit("inec", "", async (where, centre) => {
            s.say("The desk sees his name, and nothing else.");
            await see("Front desk", ["name"]);
            s.step("a-may", "Front desk asks", "Name. Everything else stays covered");
            await s.wait(1900);
            s.say("The doctor sees all of it.");
            await see("Doctor", all);
            await s.wait(1200);
            bp.push([158, 96]);
            plot();
            s.say("158 over 96, taken twice. He’s asked to come back.");
            s.step(
              "inec",
              "Blood pressure 158/96, taken twice",
              `Added in ${centre}, and copied to its twin`,
            );
            await s.wait(2600);

            // the question everyone at a staff clinic has
            s.say("Now his employer asks to look.");
            await see("His employer", []);
            const el = slip("boss");
            const p = places.inec;
            await hop(el, p.x, p.y, p.x, ringY(p));
            const n = Object.values(nodes).find((x) => alive(x.key) && route(p.on, x.on));
            if (n) {
              await along(el, p.on, n.on);
              n.boxes[1].classList.add("lit");
              await s.wait(500);
            }
            s.stamp.setAttribute("opacity", 1);
            s.say("Refused. His clinic can look, his employer can’t.");
            s.step(
              "a-may",
              "The employer asks to see the record",
              "Refused, and Yusuf can see who asked",
            );
            await s.wait(2500);
            s.stamp.setAttribute("opacity", 0);
            n?.boxes[1].classList.remove("lit");
            el.remove();
          });

          await visit("frsc", "Next month, ", async () => {
            s.say("A different clinic, and his history is already here.");
            await see("Doctor", all);
            await s.wait(1900);
            bp.push([156, 98]);
            plot();
            s.say(
              bp.length > 1
                ? "High again, so the doctor starts treatment."
                : "High. He’s asked to come back.",
            );
            await s.wait(1700);
            if (bp.length > 1) add("Amlodipine 5 mg", "pills");
            s.step(
              "frsc",
              bp.length > 1 ? "156/98, and 158/96 from last month" : "156/98",
              bp.length > 1 ? "Amlodipine 5 mg started" : "Come back in two weeks",
            );
            await s.wait(1700);
            s.say("The pharmacist sees medicines and allergies only.");
            await see("Pharmacist", ["name", "allergy", "pills"]);
            s.step("a-may", "Pharmacist asks", "Name, allergy, medicines");
            await s.wait(2300);
          });

          await visit("customs", "In March, ", async () => {
            s.say("A chest infection. The doctor picks amoxicillin.");
            await see("Doctor", all);
            await s.wait(1700);
            s.rows.allergy.text.classList.add("c-alarm");
            s.say("The record stops it: he’s allergic to penicillin.");
            s.step("customs", "Amoxicillin", "Stopped. Allergic to penicillin");
            await s.wait(2500);
            s.rows.allergy.text.classList.remove("c-alarm");
            s.say("The doctor chooses one that’s safe for him.");
            s.step("customs", "Doctor’s choice", "Azithromycin instead");
            bp.push([138, 86]);
            plot();
            await s.wait(2000);
          });

          await visit(
            "national",
            "",
            async () => {
              s.say("Opened for an emergency. He’ll see who looked, and why.");
              await see("Emergency doctor", all);
              s.step(
                "national",
                "Emergency, patient can’t speak",
                "Opened at once. Name, time and reason kept",
              );
              await s.wait(3000);
              s.say("Blood group, allergy and medicines, in seconds.");
              bp.push([134, 84]);
              plot();
              await s.wait(2200);
            },
            "One night he’s brought, unconscious, to the",
          );

          // and then everyone
          s.say("That was one person.");
          await s.tween(900, (k) => {
            const z = mix(1, 0.045, k);
            s.sheet.setAttribute(
              "transform",
              `translate(${mix(0, 276 * (1 - z), k)} ${mix(0, 241 * (1 - z), k)}) scale(${z})`,
            );
            s.map.setAttribute("opacity", k);
          });
          s.sheet.setAttribute("opacity", 0);
          crowd = 5;
          s.step(
            "a-store",
            "Visits across the country",
            "One record each, in any government clinic",
          );
          const until = s.t + 7500;
          s.wait(1500).then(() => s.say("Now everyone, in any government clinic they enter."));
          const drop = () => {
            const spot = s.spots[Math.floor(Math.random() * s.spots.length)];
            const g = draw(
              "rect",
              { class: "c-visit", x: spot.x - 5, y: spot.y - 6, width: 10, height: 12 },
              s.visits,
            );
            s.tween(1500, (k) => g.setAttribute("opacity", k < 0.75 ? 1 : 4 * (1 - k)), flat).then(
              () => g.remove(),
            );
          };
          while (s.t < until) {
            drop();
            await s.wait(95);
          }
          crowd = 1;
          s.sheet.setAttribute("opacity", 1);
          await s.tween(800, (k) => {
            const z = mix(0.045, 1, k);
            s.sheet.setAttribute(
              "transform",
              `translate(${276 * (1 - z)} ${241 * (1 - z)}) scale(${z})`,
            );
            s.map.setAttribute("opacity", 1 - k);
          });
          s.sheet.removeAttribute("transform");
        }
      })();
    },
  };

  /* ---------------------------------------------------------------- Power: the fault is seen before it happens */
  const DAY = 5000;
  const FAULTS = [
    {
      part: "battery",
      name: "Battery cell 4",
      unit: "°C",
      base: 31,
      sway: 2.2,
      limit: 55,
      rise: 3.1,
      job: "Cell 4 swapped",
    },
    {
      part: "inverter",
      name: "Inverter fan",
      unit: "°C",
      base: 38,
      sway: 3,
      limit: 65,
      rise: 3.6,
      job: "Fan changed",
    },
    {
      part: "panels",
      name: "Panels, output lost",
      unit: "%",
      base: 6,
      sway: 1.4,
      limit: 40,
      rise: 4.6,
      job: "Panels washed",
    },
  ];
  const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const power = {
    id: "power",
    title: "Power",
    sub: "What we can build: a solar site that calls for help early",
    note: "A design for what DZND can build. The site, readings and engineers are made up; the forecast is worked out live from the readings on the chart.",
    alt: "A solar site feeding a clinic and houses, its readings, a forecast of the next fault, a supervisor and two engineers",
    names: {
      panels: "Panels",
      inverter: "Inverter",
      battery: "Battery",
      box: "Site box",
      link: "Signal",
      forecast: "Forecast",
      boss: "Supervisor",
      crew: "Engineers",
    },
    lines: {
      panels: [
        "The panels stop. The battery carries the load.",
        "The panels are back and charging the battery.",
      ],
      inverter: [
        "The inverter fails. The clinic goes to its spare.",
        "The inverter is back. The houses have light.",
      ],
      battery: ["The battery is cut out. The clinic comes first.", "The battery is back."],
      box: ["The site box stops, so no readings are taken.", "The site box is back."],
      link: [
        "No signal. The site box keeps every reading.",
        "Signal back. The missing readings fill in.",
      ],
      forecast: ["The forecast is down. A plain warning line takes over.", "The forecast is back."],
      boss: ["The supervisor’s phone is off.", "The supervisor is back."],
      crew: ["The first engineer’s phone is off.", "The first engineer is back."],
    },

    build(s) {
      const { svg } = s;
      s.sun = draw("circle", { class: "w-sun", r: 13 }, svg);
      draw("path", { class: "w-land", d: "M0 150H600" }, svg);
      // power runs along the top line, thick and moving the way the energy goes
      s.flows = {};
      const flow = (id, d) => {
        draw("path", { class: "w-pipe", d }, svg);
        s.flows[id] = draw("path", { class: "w-flow", d }, svg);
      };
      flow("sun", "M126 118H176");
      flow("store", "M236 118H270");
      flow("clinic", "M374 106H410");
      flow("homes", "M374 130H498");

      const panels = s.part("panels", 6, 26, 122, 124);
      draw("text", { class: "nm", x: 8, y: 46 }, panels, "Panels");
      for (const x of [8, 68]) {
        draw("path", { class: "w-post", d: `M${x + 27} 122V150` }, panels);
        draw("path", { class: "w-panel", d: `M${x + 14} 70h42l-12 54h-42z` }, panels);
        draw(
          "path",
          {
            class: "w-cells",
            d: `M${x + 28} 70l-12 54M${x + 42} 70l-12 54M${x + 10} 88h42M${x + 6} 106h42`,
          },
          panels,
        );
      }
      const inverter = s.part("inverter", 172, 60, 66, 90);
      draw("text", { class: "nm", x: 206, y: 76, "text-anchor": "middle" }, inverter, "Inverter");
      draw("rect", { class: "w-box", x: 180, y: 86, width: 52, height: 64 }, inverter);
      s.fan = draw("g", {}, inverter);
      draw(
        "path",
        {
          class: "w-fan",
          d: "M0 0c-9-5-9-15 0-15s4 10 0 15c9-5 18 0 13 8s-9-3-13-8c0 10-9 15-13 8s8-8 13-8z",
        },
        s.fan,
      );
      put(s.fan, 206, 119);
      const battery = s.part("battery", 262, 42, 114, 108);
      draw("text", { class: "nm", x: 268, y: 62 }, battery, "Battery");
      s.cells = Array.from({ length: 6 }, (_, i) => {
        const x = 268 + i * 17.6;
        draw("rect", { class: "w-box", x, y: 74, width: 15, height: 76 }, battery);
        return draw(
          "rect",
          { class: "w-charge", x: x + 2.5, y: 77, width: 10, height: 70 },
          battery,
        );
      });
      draw("path", { class: "w-box", d: "M410 150V92h58v58z" }, svg);
      draw("text", { class: "nm", x: 410, y: 82 }, svg, "Clinic");
      s.lamps = [
        draw(
          "path",
          { class: "w-lamp", d: "M420 102h14v14h-14zM444 102h14v14h-14zM420 124h14v14h-14z" },
          svg,
        ),
      ];
      draw("path", { class: "w-cross", d: "M451 124v14M444 131h14" }, svg);
      draw("text", { class: "nm", x: 498, y: 82 }, svg, "Houses");
      draw(
        "path",
        {
          class: "w-box",
          d: "M498 150v-32l16-15 16 15v32zM534 150v-32l16-15 16 15v32zM570 150v-32l14-13 12 12v33z",
        },
        svg,
      );
      s.lamps.push(
        draw(
          "path",
          { class: "w-lamp", d: "M508 124h12v12h-12zM544 124h12v12h-12zM578 124h12v12h-12z" },
          svg,
        ),
      );

      // the road the engineer takes, back to the site
      draw("path", { class: "w-road", d: "M600 172H28" }, svg);
      draw("path", { class: "w-dash", d: "M600 172H28" }, svg);
      s.road = draw("path", { d: "M560 172H40", fill: "none" }, svg);

      // readings: site box, then the signal, then the forecast
      const box = s.part("box", 6, 198, 128, 60);
      draw("rect", { class: "w-box", x: 8, y: 200, width: 124, height: 54 }, box);
      draw("text", { class: "nm", x: 18, y: 222 }, box, "Site box");
      s.stored = draw("text", { class: "sm", x: 18, y: 243 }, box, "Sending");
      draw("path", { class: "ln", d: "M134 227h36M218 227h32v40" }, svg);
      const link = s.part("link", 168, 190, 54, 72);
      draw("path", { class: "ln", d: "M194 254l-10 0 10-40 10 40zM194 214v-4" }, link);
      s.waves = draw(
        "path",
        {
          class: "w-waves",
          d: "M184 218a14 14 0 0 1 0-18M204 218a14 14 0 0 0 0-18M177 224a24 24 0 0 1 0-30M211 224a24 24 0 0 0 0-30",
        },
        link,
      );
      draw("text", { class: "nm", x: 264, y: 232 }, svg, "Forecast");
      s.about = draw("text", { class: "sm quiet", x: 264, y: 251 }, svg, "");
      s.dot = draw(
        "rect",
        { class: "w-bit", x: -5, y: -5, width: 10, height: 10, opacity: 0 },
        svg,
      );

      const chart = s.part("forecast", 6, 266, 394, 198);
      draw("rect", { class: "w-chart", x: 8, y: 268, width: 390, height: 194 }, chart);
      s.clip = `w-clip-${Math.random().toString(36).slice(2)}`;
      const clip = draw("clipPath", { id: s.clip }, svg);
      draw("rect", { x: 9, y: 269, width: 388, height: 192 }, clip);
      s.plot = draw("g", { "clip-path": `url(#${s.clip})` }, chart);
      s.ahead = draw("rect", { class: "w-ahead", y: 268, height: 194 }, s.plot);
      s.band = draw("path", { class: "w-band" }, s.plot);
      s.days = draw("g", {}, s.plot);
      s.dayText = Array.from({ length: 11 }, (_, i) => {
        draw("path", { class: "w-tick", d: `M${i * 41} 268v194` }, s.days);
        return draw(
          "text",
          { class: "sm quiet", x: (i + 0.5) * 41, y: 454, "text-anchor": "middle" },
          s.days,
          "",
        );
      });
      s.limit = draw("path", { class: "w-limit", d: "M8 296H398" }, s.plot);
      s.warn = draw("path", { class: "w-warn", d: "M8 340H398", opacity: 0 }, s.plot);
      s.cone = draw("path", { class: "w-cone" }, s.plot);
      s.guess = draw("path", { class: "w-guess" }, s.plot);
      s.line = draw("path", { class: "w-line" }, s.plot);
      s.now = draw("rect", { class: "w-now", x: -5, y: -5, width: 10, height: 10 }, s.plot);
      s.limitText = draw("text", { class: "sm warn", x: 18, y: 288 }, s.plot, "");
      s.when = draw("g", { opacity: 0 }, s.plot);
      draw("path", { class: "w-mark", d: "M0 296V462" }, s.when);
      s.whenText = draw("text", { class: "nm warn", x: 7, y: 318 }, s.when, "");
      s.dark = draw("g", { class: "w-dark" }, chart);
      draw("rect", { x: 236, y: 268, width: 162, height: 194 }, s.dark);
      draw(
        "text",
        { class: "nm on", x: 317, y: 372, "text-anchor": "middle" },
        s.dark,
        "No forecast",
      );

      const boss = s.part("boss", 412, 198, 182, 118);
      s.bossBox = draw("rect", { class: "w-box", x: 414, y: 200, width: 178, height: 114 }, boss);
      draw("text", { class: "nm", x: 426, y: 224 }, boss, "Supervisor");
      s.bossText = draw("text", { class: "sm", x: 426, y: 247 }, boss, "Nothing to decide");
      s.ask = draw("g", { class: "arch-ask", opacity: 0 }, svg);
      ["Send", "Wait"].forEach((word, i) => {
        const b = draw(
          "g",
          { class: `arch-say${i ? " no" : ""}`, role: "button", tabindex: -1 },
          s.ask,
        );
        b.setAttribute("aria-label", i ? "Wait a day" : "Send an engineer");
        draw("rect", { x: 424 + i * 82, y: 262, width: 76, height: 42, rx: 3 }, b);
        draw("text", { class: "md", x: 462 + i * 82, y: 290, "text-anchor": "middle" }, b, word);
        const press = (e) => {
          if (e.key && e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (s.asking) s.choice = !i;
        };
        b.addEventListener("click", press);
        b.addEventListener("keydown", press);
      });

      const crew = s.part("crew", 412, 328, 182, 136);
      draw("text", { class: "nm", x: 414, y: 347 }, crew, "Engineers");
      draw("path", { class: "ln", d: "M414 404H592M414 461H592" }, crew);
      const van = (x, y, parent) => {
        const g = draw("g", { class: "w-van" }, parent);
        draw("path", { class: "body", d: "M-34-10v-24h42l16 13v11z" }, g);
        draw("path", { class: "glass", d: "M9-30l11 9H9z" }, g);
        draw("circle", { cx: -20, cy: -8, r: 7 }, g);
        draw("circle", { cx: 12, cy: -8, r: 7 }, g);
        put(g, x, y);
        return g;
      };
      s.vans = [van(454, 403, crew), van(454, 460, crew)];
      s.tags = ["First", "Second"].map((t, i) =>
        draw("text", { class: "sm", x: 500, y: 396 + i * 57 }, crew, t),
      );
      s.trip = van(0, 0, svg);
      s.trip.setAttribute("opacity", 0);
    },

    run(s) {
      const px = 41;
      const NOW = 236;
      let day = 0;
      let fault = FAULTS[0];
      let level = 0; // how far the fault has grown, in the reading's own units
      let growing = false;
      let grown = 0;
      let turn = 0;
      let state = "quiet";
      let points = [];
      let charge = 0.7;
      let shed = false;
      let spare = false;
      const light = () => Math.max(0, Math.sin((((day % 1) - 0.25) * Math.PI) / 0.5));
      const night = () => day % 1 < 0.24 || day % 1 > 0.76;
      const reading = () =>
        fault.base +
        fault.sway * Math.sin((day - 0.3) * Math.PI * 2) +
        level +
        Math.sin(day * 47) * 0.25;
      const span = () => fault.limit * 1.12 - fault.base * 0.55;
      const Y = (v) => 456 - ((v - fault.base * 0.55) / span()) * 178;
      const X = (d) => NOW + (d - day) * px;
      const name = (d) => WEEK[((Math.floor(d) % 7) + 7) % 7];
      const cutOut = () => state === "cut";

      /** Least squares through the last two days that got here. This is the forecast itself, not a drawing of one. */
      const fit = () => {
        const seen = points.filter((p) => p.known && p.d > day - 2.1);
        if (seen.length < 14) return null;
        const n = seen.length;
        const mx = seen.reduce((a, p) => a + p.d, 0) / n;
        const flatV = (p) => p.v - fault.sway * Math.sin((p.d - 0.3) * Math.PI * 2);
        const my = seen.reduce((a, p) => a + flatV(p), 0) / n;
        let up = 0;
        let down = 0;
        for (const p of seen) {
          up += (p.d - mx) * (flatV(p) - my);
          down += (p.d - mx) ** 2;
        }
        const slope = up / down;
        const at = (d) => my + slope * (d - mx);
        return {
          slope,
          at,
          cross: slope > 0.6 ? mx + (fault.limit - my) / slope : null,
          late: day - seen.at(-1).d,
        };
      };

      let every = 0;
      let half = false;
      let shown = null;
      s.each((t, dt) => {
        day += dt / DAY;
        if (growing && !cutOut()) {
          grown += dt / DAY;
          level = fault.rise * Math.max(0, grown) ** 1.25;
        }
        // the sky and the site
        const arc = ((day % 1) - 0.25) / 0.5;
        s.sun.setAttribute("opacity", arc > 0 && arc < 1 ? 1 : 0);
        put(s.sun, mix(150, 580, clamp(arc)), 44 - Math.sin(clamp(arc) * Math.PI) * 26);
        const sun = s.up("panels") ? light() : 0;
        const inv = s.up("inverter");
        const bat = s.up("battery") && !(cutOut() && fault.part === "battery");
        // when the battery runs low the houses go first, and an empty battery hands the clinic to its generator
        if (charge < 0.3 && !shed) {
          shed = true;
          if (!s.up("panels")) s.say("Battery low. The houses go off so the clinic stays on.");
        } else if (charge > 0.5) shed = spare = false;
        if (charge <= 0.03 && !spare) {
          spare = true;
          s.say("Battery empty. The clinic starts its generator.");
        }
        charge = clamp(charge + (dt / DAY) * (sun * 1.5 - (shed ? 0.16 : 0.46)), 0.03, 1);
        s.cells.forEach((c, i) => {
          const hot = fault.part === "battery" && i === 3 && growing;
          const h = bat ? 70 * charge : 0;
          c.setAttribute("y", 147 - h);
          c.setAttribute("height", h);
          c.classList.toggle("hot", hot && level > 5);
        });
        const run = (id, on, speed = 1) => {
          const f = s.flows[id];
          f.setAttribute("opacity", on ? 1 : 0);
          f.setAttribute("stroke-dashoffset", -((t / 26) * speed) % 32);
        };
        run("sun", sun > 0.05, 0.4 + sun);
        run("store", bat && inv && (sun > 0.05 || charge > 0.06), sun > 0.4 ? 1 : -0.7);
        const clinic = true;
        const homes = inv && !cutOut() && (sun > 0.4 || (bat && !shed));
        run("clinic", clinic);
        run("homes", homes);
        s.lamps[0].classList.toggle("lit", clinic);
        s.lamps[1].classList.toggle("lit", homes && night());
        s.lamps[1].classList.toggle("out", !homes);
        if (inv) put(s.fan, 206, 119, `rotate(${(t / 3.2) % 360})`);
        else put(s.fan, 206, 119);

        // one reading every fortieth of a day, if the box is there to take it
        every += dt;
        if (every > DAY / 24) {
          every = 0;
          if (s.up("box")) points.push({ d: day, v: reading(), known: s.up("link") });
          points = points.filter((p) => p.d > day - 7);
          const kept = points.filter((p) => !p.known).length;
          s.stored.textContent = !s.up("box") ? "Stopped" : kept ? `${kept} kept` : "Sending";
          s.stored.classList.toggle("warn", kept > 0);
        }
        if ((half = !half)) drawChart();
      });

      const drawChart = () => {
        const ok = s.up("forecast");
        s.dark.setAttribute("opacity", ok ? 0 : 1);
        const unit = fault.unit;
        s.about.textContent = fault.name;
        const ly = Y(fault.limit);
        s.limit.setAttribute("d", `M8 ${ly}H398`);
        s.limitText.setAttribute("y", ly - 7);
        s.limitText.textContent = `Fails at ${fault.limit}${unit}`;
        const wy = Y(mix(fault.base, fault.limit, 0.72));
        s.warn.setAttribute("d", `M8 ${wy}H398`);
        s.warn.setAttribute("opacity", ok ? 0 : 1);
        s.ahead.setAttribute("x", NOW);
        s.ahead.setAttribute("width", 162);
        // what this part does when it is well
        const xs = Array.from({ length: 81 }, (_, i) => day - 5.7 + i * 0.125);
        const well = (d, k) =>
          Y(fault.base + fault.sway * Math.sin((d - 0.3) * Math.PI * 2) + k * (fault.sway + 1.6));
        s.band.setAttribute(
          "d",
          `M${xs.map((d) => `${X(d)} ${well(d, 1)}`).join("L")}L${xs
            .reverse()
            .map((d) => `${X(d)} ${well(d, -1)}`)
            .join("L")}Z`,
        );
        // measured: broken wherever a reading has not arrived yet
        let d = "";
        let last = null;
        for (const p of points) {
          if (!p.known) {
            last = null;
            continue;
          }
          d += `${last && p.d - last < 0.14 ? "L" : "M"}${X(p.d).toFixed(1)} ${Y(p.v).toFixed(1)}`;
          last = p.d;
        }
        s.line.setAttribute("d", d || "M0 0");
        const seen = points.filter((p) => p.known).at(-1);
        s.now.setAttribute("opacity", seen ? 1 : 0);
        if (seen) put(s.now, X(seen.d), Y(seen.v));
        const first = Math.ceil(day - 6.6);
        put(s.days, X(first), 0);
        if (first !== s.first) {
          s.first = first;
          s.dayText.forEach((t, i) => (t.textContent = name(first + i).slice(0, 3)));
        }
        // ahead of now: the fitted line, and how wrong it could be
        const f = ok ? fit() : null;
        shown = f;
        const show = f && f.slope > 1.2 && state !== "quiet" && state !== "fixed";
        s.guess.setAttribute("opacity", show ? 1 : 0);
        s.cone.setAttribute("opacity", show ? 1 : 0);
        s.when.setAttribute("opacity", show && f.cross && X(f.cross) < 396 ? 1 : 0);
        if (show) {
          const from = seen?.d ?? day;
          const to = Math.min(f.cross ?? day + 4, day + 5);
          const wide = 1.4 + f.late * 3;
          s.guess.setAttribute("d", `M${X(from)} ${Y(f.at(from))}L${X(to)} ${Y(f.at(to))}`);
          s.cone.setAttribute(
            "d",
            `M${X(from)} ${Y(f.at(from))}L${X(to)} ${Y(f.at(to) + wide * (to - from))}V${Y(f.at(to) - wide * (to - from))}Z`,
          );
          if (f.cross) {
            put(s.when, X(f.cross), 0);
            s.whenText.textContent = name(f.cross).slice(0, 3);
            s.whenText.setAttribute("y", ly + 24);
            const edge = X(f.cross) > 350;
            s.whenText.setAttribute("x", edge ? -7 : 7);
            s.whenText.setAttribute("text-anchor", edge ? "end" : "start");
            s.when.firstChild.setAttribute("d", `M0 ${ly}V462`);
          }
        }
      };

      // readings travel; kept ones go up in order once there is a signal
      (async () => {
        for (;;) {
          await s.wait(900);
          if (!s.up("box") || !s.up("link")) continue;
          s.dot.setAttribute("opacity", 1);
          await s.tween(420, (k) => put(s.dot, mix(134, 250, k), 227), flat);
          await s.tween(200, (k) => put(s.dot, 250, mix(227, 266, k)), flat);
          s.dot.setAttribute("opacity", 0);
        }
      })();
      (async () => {
        for (;;) {
          await s.wait(60);
          if (!s.up("link") || !s.up("box")) continue;
          const missing = points.find((p) => !p.known);
          if (!missing) continue;
          const n = points.filter((p) => !p.known).length;
          if (n === 1 || n % 12 === 0)
            s.step("link", `${n} readings kept at the site`, "Sent in order, into the gap");
          missing.known = true;
        }
      })();
      s.each(() =>
        s.waves.setAttribute("opacity", s.up("link") ? 0.55 + 0.45 * Math.sin(s.t / 240) : 0),
      );

      const ring = async (id, name, x, y) =>
        s.reach(id, () => s.wait(520), { x, y, name, wait: 800 });

      const decide = async (why, given) => {
        const who = (await ring("boss", "Supervisor", 431, 268)) ? "Supervisor" : "Deputy";
        if (who === "Deputy") s.say("Three calls, no answer. The deputy decides.");
        s.bossText.textContent = who === "Deputy" ? "Deputy: send?" : why;
        s.asking = true;
        s.choice = null;
        s.ask.setAttribute("opacity", 1);
        s.ask.classList.add("on");
        s.ask.querySelectorAll("g").forEach((b) => b.setAttribute("tabindex", 0));
        const from = s.t;
        await s.until(() => s.choice !== null || s.t - from > 3400);
        s.asking = false;
        s.ask.setAttribute("opacity", 0);
        s.ask.classList.remove("on");
        s.ask.querySelectorAll("g").forEach((b) => b.setAttribute("tabindex", -1));
        const yes = s.choice ?? true;
        s.bossText.textContent = yes ? "Engineer sent" : "Asked to wait";
        s.step("boss", given, yes ? `${who}: send an engineer` : `${who}: wait a day`);
        return yes;
      };
      const dispatch = async () => {
        let i = 0;
        s.say("The nearest engineer with the part is called.");
        if (!(await ring("crew", "First engineer", 526, 378))) {
          i = 1;
          s.say("Three calls, no answer. The second engineer goes.");
        }
        s.step(
          "crew",
          `${fault.name}, before ${shown?.cross ? name(shown.cross) : "it fails"}`,
          `${i ? "Second" : "First"} engineer on the road`,
        );
        const v = s.vans[i];
        await s.tween(
          720,
          (k) => {
            put(v, mix(454, 575, k * k), i ? 460 : 403);
            v.setAttribute("opacity", clamp(3 - 3 * k));
          },
          flat,
        );
        const goal = { battery: 318, inverter: 206, panels: 66 }[fault.part];
        s.trip.setAttribute("opacity", 1);
        await s.tween(2300, (k) => put(s.trip, mix(700, goal, k), 180, "scale(-.82 .82)"));
        s.say(`On site. ${fault.job}.`);
        await s.wait(1300);
        const was = level;
        growing = false;
        const early = shown?.cross ? Math.max(0, Math.round(shown.cross - day)) : 0;
        const wasCut = state === "cut";
        state = "fixed";
        if (!s.up(fault.part)) s.toggle(fault.part);
        s.tween(900, (k) => (level = was * (1 - k)), out);
        s.step(fault.part, "Engineer on site", fault.job);
        await s.wait(1000);
        s.say(
          wasCut
            ? "Fixed. The clinic never lost power."
            : early > 0
              ? `Fixed ${early} ${early === 1 ? "day" : "days"} before it would have failed.`
              : "Fixed in time. The lights stayed on.",
        );
        await s.tween(1700, (k) => put(s.trip, mix(goal, -60, k), 180, "scale(-.82 .82)"));
        s.trip.setAttribute("opacity", 0);
        await s.tween(
          700,
          (k) => {
            put(v, mix(540, 454, k), i ? 460 : 403);
            v.setAttribute("opacity", k);
          },
          out,
        );
        s.bossText.textContent = "Nothing to decide";
      };

      // the site protects itself: at the limit the box cuts the part out, with or without a signal
      (async () => {
        for (;;) {
          await s.until(() => growing && state !== "cut" && reading() >= fault.limit);
          state = "cut";
          s.say("At the limit, the site box cuts it out by itself.");
          s.step(
            "box",
            `${fault.name} at ${fault.limit}${fault.unit}`,
            "Cut out. Clinic kept on, houses dropped",
          );
        }
      })();

      (async () => {
        // a few quiet days already on the chart
        day = 5.3;
        for (let d = 0; d < 5.3; d += 1 / 24) {
          const keep = day;
          day = d;
          points.push({ d, v: reading(), known: true });
          day = keep;
        }
        for (;;) {
          s.say("All well. Readings come in day and night.");
          s.step("box", "Heat, charge and output, all day", "Sent to the forecast");
          await s.wait(2600);
          growing = true;
          grown = 0;
          state = "quiet";
          await s.until(() => level > 3.2 || state === "cut");
          state = state === "cut" ? "cut" : "watch";
          if (s.up("forecast") && s.up("link") && s.up("box") && state !== "cut") {
            s.say(`${fault.name}: a little above normal, and rising.`);
            s.step(
              "forecast",
              `${fault.name}, last two days`,
              "Rising faster than the weather explains",
            );
          }
          // the forecast speaks when the line meets the limit inside four days; without it, only the plain line does
          let how = null;
          await s.until(() => {
            const f = shown;
            if (state === "cut") return (how = "cut");
            if (s.up("forecast") && f && f.cross && f.cross - day < 3.9 && f.late < 0.6)
              return (how = "forecast");
            const last = points.filter((p) => p.known).at(-1);
            if (
              !s.up("forecast") &&
              last &&
              last.d > day - 0.2 &&
              last.v > mix(fault.base, fault.limit, 0.72)
            )
              return (how = "line");
            return false;
          });
          if (how === "cut" && !s.up("link")) {
            s.say("Cut out safely. Help is called when the signal is back.");
            await s.until(() => s.up("link"));
          }
          const on = shown?.cross ? name(shown.cross) : null;
          if (how === "forecast") {
            s.say(`At this rate it fails on ${on}.`);
            s.step(
              "forecast",
              "Two days of readings",
              `Reaches ${fault.limit}${fault.unit} on ${on}`,
            );
            await s.wait(1500);
          } else if (how === "line") {
            s.say("It crossed the plain warning line. Less notice, still in time.");
            await s.wait(1500);
          }
          while (
            !(await decide(
              on ? `Fails on ${on}.` : "Cut out. Send now?",
              `${fault.name}. ${on ? `Fails on ${on}` : "Needs someone now"}`,
            ))
          ) {
            s.say("Asked to wait a day. It keeps watching.");
            await s.wait(DAY);
            if (state === "cut") s.say("It reached the limit while waiting, and was cut out.");
          }
          await dispatch();
          await s.wait(3200);
          turn++;
          points = points.filter((p) => p.known);
          fault = FAULTS[turn % FAULTS.length];
          level = 0;
          state = "quiet";
          // the chart moves to the next part, with its own quiet week behind it
          const keep = day;
          points = [];
          for (let d = keep - 5.7; d < keep; d += 1 / 24) {
            day = d;
            points.push({ d, v: reading(), known: true });
          }
          day = keep;
        }
      })();
    },
  };

  /* ---------------------------------------------------------------- the squares, and one of them opened up */
  const mount = (root) => {
    const live = new Set();
    let paused = false;
    let opened = null;
    const make = (tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text) el.textContent = text;
      return el;
    };
    const told = make("p", "arch-sr");
    told.setAttribute("aria-live", "polite");
    root.append(told);

    /** Runs a system: its line of text, and for people who asked for less movement, one step at a time. */
    const start = (def, into, line, onStep) => {
      const run = { seen: true, halt: false, stepping: calm, rush: calm };
      const host = {
        say: (text) => (line.textContent = text),
        told: (text) => (told.textContent = text),
        step: (entry) => {
          onStep?.(entry);
          if (run.stepping) {
            run.halt = true;
            run.rush = false;
          }
        },
        woke: () => run.stepping && run.next(),
      };
      run.next = () => {
        run.halt = false;
        run.rush = calm;
      };
      run.sim = new Sim(def, host);
      into.append(run.sim.svg);
      live.add(run);
      return run;
    };

    let last = 0;
    const loop = (now) => {
      const dt = Math.min(50, now - last);
      last = now;
      for (const run of live) {
        if (run.halt || !run.seen) continue;
        if (opened ? run !== opened : paused) continue;
        run.sim.tick(run.rush ? dt * 24 : dt);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);

    const dialog = make("dialog", "arch-open");
    dialog.setAttribute("aria-labelledby", "arch-open-name");
    document.body.append(dialog);

    const list = (label, value) => {
      const row = make("div");
      row.append(make("dt", "", label), make("dd", "", value));
      return row;
    };
    const openUp = (def, from) => {
      dialog.replaceChildren();
      dialog.style.setProperty("--c", def.color ?? "");
      dialog.className = `arch-open arch-${def.id}`;
      const head = make("header");
      const name = make("h3", "arch-name", def.title);
      name.id = "arch-open-name";
      const close = make("button", "arch-btn", "Close");
      close.type = "button";
      close.addEventListener("click", () => dialog.close());
      head.append(name, make("p", "", def.sub), close);

      const stage = make("div", "arch-stage");
      const line = make("p", "arch-line");
      const side = make("div", "arch-side");
      const now = make("div", "arch-now");
      const keys = make("div", "arch-keys");
      const play = make("button", "arch-btn", calm ? "Play" : "Pause");
      const next = make("button", "arch-btn line", "Next step");
      play.type = next.type = "button";
      keys.append(play, next);
      const past = make("ol", "arch-past");
      const show = (e) => {
        now.replaceChildren(make("h4", "", e.part));
        const dl = make("dl");
        dl.append(list("In", e.given), list("Out", e.gave));
        now.append(dl);
      };
      const run = start(def, stage, line, (e) => {
        show(e);
        const li = make("li");
        const b = make("button", "", "");
        b.type = "button";
        b.append(make("b", "", e.part), make("span", "", e.gave));
        b.addEventListener("click", () => show(e));
        li.append(b);
        past.prepend(li);
        while (past.children.length > 40) past.lastChild.remove();
      });
      const label = () => (play.textContent = run.stepping || run.stopped ? "Play" : "Pause");
      play.addEventListener("click", () => {
        if (run.stepping || run.stopped) {
          run.stepping = run.stopped = run.rush = false;
          run.halt = false;
        } else run.halt = run.stopped = true;
        label();
      });
      next.addEventListener("click", () => {
        run.stopped = false;
        run.stepping = true;
        run.next();
        label();
      });
      show({ part: def.title, given: "Waiting for the first request", gave: "Nothing yet" });
      side.append(
        now,
        keys,
        make("h4", "arch-h", "What happened"),
        past,
        make("p", "arch-note", def.note),
      );
      const body = make("div", "arch-body");
      const left = make("div", "arch-left");
      left.append(
        stage,
        line,
        make("p", "arch-hint", "Tap any part to break it. Tap again to mend it."),
      );
      body.append(left, side);
      dialog.append(head, body);
      dialog.showModal();
      opened = run;
      dialog.onclose = () => {
        live.delete(run);
        opened = null;
        dialog.replaceChildren();
        from.focus();
      };
    };

    const grid = make("div", "arch-grid");
    const watch = new IntersectionObserver((all) => {
      for (const e of all) e.target.run.seen = e.isIntersecting;
    });
    for (const def of [orders, people, country, power].filter(Boolean)) {
      const cell = make("article", `arch-cell arch-${def.id}`);
      const head = make("header");
      const words = make("div");
      words.append(make("h3", "arch-name", def.title), make("p", "", def.sub));
      const open = make("button", "arch-expand");
      open.type = "button";
      open.setAttribute("aria-label", `Open ${def.title} full screen`);
      open.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>';
      open.addEventListener("click", () => openUp(def, open));
      head.append(words, open);
      const stage = make("div", "arch-stage");
      const line = make("p", "arch-line");
      cell.append(head, stage, line);
      grid.append(cell);
      cell.run = start(def, stage, line);
      cell.run.seen = false;
      watch.observe(cell);
      if (calm) {
        const next = make("button", "arch-btn line", "Next step");
        next.type = "button";
        next.addEventListener("click", () => cell.run.next());
        cell.append(next);
      }
    }
    const foot = make("div", "arch-foot");
    foot.append(make("p", "", "Tap any part to break it, and again to mend it."));
    if (!calm) {
      const stop = make("button", "arch-btn line", "Pause");
      stop.type = "button";
      stop.addEventListener("click", () => {
        paused = !paused;
        stop.textContent = paused ? "Play" : "Pause";
      });
      foot.append(stop);
    }
    root.append(
      foot,
      grid,
      make(
        "p",
        "arch-fine",
        "No agency named in Country uses it, asked for it or endorses it. Every person and number here is made up.",
      ),
    );
  };
  document.querySelectorAll("[data-architectures]").forEach(mount);
})();

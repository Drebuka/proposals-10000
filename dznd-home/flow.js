/*
 * One order, six steps, run end to end. Anything can be changed, stopped or broken while it runs; every answer comes
 * from the state of the order at that moment, never from a script.
 */
(() => {
  const $ = (q, el = document) => el.querySelector(q);
  const naira = (n) => `₦${n.toLocaleString("en-NG")}`;
  const PRICE = 42000;
  const RIDER = 3500;
  const STOCK = 12;
  const talk = $("#talk");
  const steps = [...document.querySelectorAll("#steps li")];
  const parcel = $("#parcel");
  const go = $("#go");
  const halt = $("#halt");
  const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let qty = 3;
  let limit = 200000;
  const cut = new Set();
  let run = 0; // which order this is: an older one stops as soon as a new one starts
  let order = null;
  let stopped = false;
  let wake = null; // called when something the order waits on has changed

  const wait = (ms) => new Promise((r) => setTimeout(r, quick ? 60 : ms));
  const change = () => new Promise((r) => (wake = r));
  const poke = () => {
    const w = wake;
    wake = null;
    w?.();
  };

  const say = (who, text, choices) => {
    const el = document.createElement("div");
    el.className = who;
    const names = {
      customer: "Customer",
      agent: "Agent",
      owner: "To you",
      reply: "To the customer",
    };
    if (names[who]) {
      const b = document.createElement("b");
      b.textContent = names[who];
      el.append(b);
    }
    el.append(text);
    let answer;
    if (choices) {
      const row = document.createElement("div");
      answer = new Promise((r) =>
        choices.forEach((c, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = c;
          b.addEventListener("click", () => {
            row.querySelectorAll("button").forEach((x) => (x.disabled = true));
            r(i);
          });
          row.append(b);
        }),
      );
      el.append(row);
    }
    talk.append(el);
    talk.scrollTop = talk.scrollHeight;
    return answer;
  };

  const mark = (i, state) => {
    steps[i].classList.remove("busy", "did", "wait");
    if (state) steps[i].classList.add(state);
  };
  const label = (i) => {
    const off = cut.has(i);
    steps[i].classList.toggle("cut", off);
    $("button", steps[i]).setAttribute("aria-pressed", String(off));
    $("small", steps[i]).textContent = off ? "Broken. Tap to fix" : "Tap to break";
  };

  /** Waits here, saying why once, until the step is mended. */
  const mend = async (i, id, why) => {
    say("owner", why);
    mark(i, "wait");
    while (cut.has(i)) {
      await change();
      if (id !== run) return;
    }
    mark(i, "busy");
    say("agent", "It’s back. Carrying on from here.");
    await wait(700);
  };

  const vases = (n) => `${n} ${n === 1 ? "vase" : "vases"}`;
  const work = [
    async (o, id) => {
      if (cut.has(0))
        await mend(
          0,
          id,
          "I can’t read messages right now. This one is kept, and nothing is lost.",
        );
      if (id !== run) return;
      say("agent", `${vases(o.qty)}, delivered on Friday.`);
    },
    async (o, id) => {
      if (cut.has(1)) {
        const a = await say("owner", `I can’t see the stock list. Do we have ${vases(o.qty)}?`, [
          "Yes, we do",
          "No",
        ]);
        if (id !== run) return;
        if (a) return "Sorry, we’re out of those today. We’ll write to you when they’re back.";
        return void say("agent", "Set aside on your word.");
      }
      if (o.qty > STOCK) {
        const a = await say(
          "reply",
          `The shop has ${STOCK} today. Take ${STOCK} on Friday and the other ${o.qty - STOCK} next week?`,
          ["Yes, that works", "No, leave it"],
        );
        if (id !== run) return;
        if (a) return "No problem. Nothing was charged.";
        o.split = true;
        return void say("agent", `${STOCK} set aside now, ${o.qty - STOCK} on order.`);
      }
      say("agent", `${STOCK} in stock. ${o.qty} set aside.`);
    },
    async (o, id) => {
      if (cut.has(2))
        await mend(
          2,
          id,
          "The price list won’t open. I won’t guess a price, so I’m holding this order.",
        );
      if (id !== run) return;
      o.total = o.qty * PRICE + RIDER;
      say("agent", `${naira(o.total)}, with the rider.`);
      await wait(700);
      if (id !== run || o.total <= limit) return;
      mark(2, "wait");
      const a = await say(
        "owner",
        `This order is ${naira(o.total)}. You asked me to check anything above ${naira(limit)}. Go ahead?`,
        ["Go ahead", "Don’t"],
      );
      if (id !== run) return;
      if (a) return "Sorry, we can’t take this order today. Nothing was charged.";
      mark(2, "busy");
    },
    async (o, id) => {
      if (cut.has(3))
        await mend(
          3,
          id,
          "The payment didn’t go through after three tries. The vases are held, and no rider is booked until it’s paid.",
        );
      if (id !== run) return;
      o.paid = true;
      say("agent", `${naira(o.total)} paid.`);
    },
    async (o) => {
      if (!cut.has(4)) return void say("agent", "Rider booked for Friday morning.");
      say("agent", "The rider isn’t answering. Trying the second one.");
      await wait(900);
      say("agent", "Second rider booked for Friday morning.");
    },
    async (o) => {
      if (cut.has(5)) {
        say("agent", "WhatsApp is down. Sending it as a text message instead.");
        await wait(900);
      }
      say(
        "reply",
        o.split
          ? `Paid, thank you. ${STOCK} vases arrive on Friday and the rest next week.`
          : `Paid, thank you. Your ${o.qty === 1 ? "vase arrives" : "vases arrive"} on Friday.`,
      );
    },
  ];

  const finish = (text) => {
    say("note", text);
    parcel.classList.remove("on");
    order = null;
    halt.disabled = true;
    go.textContent = "Go again";
  };

  const start = async () => {
    const id = ++run;
    poke();
    stopped = false;
    halt.textContent = "Stop";
    halt.disabled = false;
    go.textContent = "Start over";
    talk.replaceChildren();
    steps.forEach((_, i) => mark(i));
    const o = (order = { qty, paid: false });
    say(
      "customer",
      `Hello, can I get ${o.qty} of the two-handled ${o.qty === 1 ? "vase" : "vases"}, delivered on Friday?`,
    );
    parcel.style.setProperty("--at", 0);
    parcel.classList.add("on");
    for (let i = 0; i < work.length; i++) {
      await wait(900);
      while (stopped && id === run) await change();
      if (id !== run) return;
      o.at = i;
      parcel.style.setProperty("--at", i);
      mark(i, "busy");
      await wait(800);
      while (stopped && id === run) await change();
      if (id !== run) return;
      const no = await work[i](o, id);
      if (id !== run) return;
      if (no) {
        mark(i, "wait");
        await wait(500);
        if (id !== run) return;
        say("reply", no);
        return finish("The order is closed, and written down with the reason.");
      }
      mark(i, "did");
    }
    await wait(600);
    if (id === run) finish(cut.size ? "Done, even with something broken." : "Done, end to end.");
  };

  go.addEventListener("click", start);
  halt.addEventListener("click", () => {
    stopped = !stopped;
    halt.textContent = stopped ? "Carry on" : "Stop";
    if (stopped)
      say(
        "note",
        order?.paid
          ? "Stopped. It’s paid, and the customer won’t be charged twice."
          : "Stopped. Nothing has been charged.",
      );
    else {
      say("note", "Picking up exactly where it stopped.");
      poke();
    }
  });
  steps.forEach((li, i) =>
    $("button", li).addEventListener("click", () => {
      if (cut.has(i)) cut.delete(i);
      else cut.add(i);
      label(i);
      poke();
    }),
  );
  document.querySelectorAll("[data-q]").forEach((b) =>
    b.addEventListener("click", () => {
      qty = Math.min(30, Math.max(1, qty + Number(b.dataset.q)));
      $("#qty").textContent = qty;
    }),
  );
  $("#limit").addEventListener("input", (e) => {
    limit = Number(e.target.value);
    $("#lim").textContent = naira(limit);
  });
  say("customer", "Hello, can I get 3 of the two-handled vases, delivered on Friday?");
  say("note", "Press Go and watch the agent handle it.");
})();

/* Site Health: reads what anyone can read about a website, in the visitor's own browser. It opens the site the way a
 * visitor does, then asks the public records: names (Google), the danger list (Cloudflare) and the domain register.
 * It can't see inside the site, and where a site or a register won't answer, it says so. */
(() => {
  const box = document.querySelector("#vitals");
  if (!box) return;
  const form = box.querySelector("form");
  const input = form.querySelector("input");
  const button = form.querySelector("button");
  const msg = box.querySelector("[role=status]");
  const next = box.querySelector(".after");
  const beats = Object.fromEntries(
    [...box.querySelectorAll("[data-beat]")].map((b) => [b.dataset.beat, b]),
  );
  const WAIT = 12000;
  let run = 0;

  /* ── asking ── */
  const ask = async (url, options) => {
    const r = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: AbortSignal.timeout(WAIT),
      ...options,
    });
    if (options?.mode !== "no-cors" && !r.ok)
      throw Object.assign(new Error("refused"), { status: r.status });
    return r;
  };
  const dns = async (name, type) => {
    const r = await ask(
      `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}&cd=1`,
    );
    const d = await r.json();
    if (d.Status !== 0 && d.Status !== 3) throw new Error("names");
    return d;
  };
  const lives = async (name) => {
    const all = await Promise.allSettled([dns(name, "A"), dns(name, "AAAA")]);
    if (all.some((d) => d.value?.Answer?.some((a) => a.type === 1 || a.type === 28))) return true;
    if (all.some((d) => d.reason)) throw new Error("names");
    return false;
  };
  /** How long the site took to answer over a secure connection, or null when the browser was refused. */
  const opens = async (host) => {
    const began = performance.now();
    try {
      await ask(`https://${host}/`, { mode: "no-cors" });
      return (performance.now() - began) / 1000;
    } catch {
      return null;
    }
  };
  /** The domain you pay for: shop.name.com belongs to name.com. An address that points elsewhere is asked about by its parent. */
  const owner = async (host) => {
    for (let name = host; name.includes("."); name = name.slice(name.indexOf(".") + 1)) {
      const d = await dns(name, "SOA").catch(() => null);
      if (!d) return name;
      const points = d.Answer?.some((a) => a.type === 5);
      const zone = (points ? [] : [...(d.Answer ?? []), ...(d.Authority ?? [])]).find(
        (a) => a.type === 6,
      );
      const owns = zone?.name.replace(/\.$/, "").toLowerCase() ?? "";
      if (owns.includes(".") && (host === owns || host.endsWith("." + owns))) return owns;
    }
    return host;
  };
  /* addresses lent out by a host: the name, its bill and its email belong to them */
  const LENT =
    /(?:^|\.)(?:vercel\.app|netlify\.app|pages\.dev|workers\.dev|web\.app|firebaseapp\.com|github\.io|gitlab\.io|herokuapp\.com|onrender\.com|myshopify\.com|wixsite\.com|weebly\.com|wordpress\.com|blogspot\.com|webflow\.io|framer\.(?:app|website|ai)|carrd\.co|squarespace\.com|godaddysites\.com|notion\.site)$/;
  /** The register that holds a name, from the public list of registers, and what it says about it. */
  let registers;
  const register = async (name) => {
    registers ??= ask("https://data.iana.org/rdap/dns.json", { cache: "default" }).then((r) =>
      r.json(),
    );
    registers.catch(() => (registers = undefined));
    const ending = name.split(".").pop();
    const base = (await registers).services
      .find(([ends]) => ends.includes(ending))?.[1]
      .find((u) => u.startsWith("https:"));
    if (!base) throw new Error("no register");
    const page = `${base.replace(/\/?$/, "/")}domain/${encodeURIComponent(name)}`;
    // a busy register often answers the second time
    const read = () => ask(page, { referrerPolicy: "origin" });
    return (await read().catch(read)).json();
  };
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

  /* ── the five beats: each gives [state, what we found, what to do] ── */
  const good = (t, d = "") => ["good", t, d];
  const bad = (t, d = "") => ["bad", t, d];
  const open = (t, d = "") => ["open", t, d];
  const secs = (s) => (s < 0.95 ? "in under a second" : `in ${s.toFixed(1)} seconds`);

  const padlock = ({ time }) =>
    time === null
      ? open(
          "We couldn’t open it from here.",
          "It may be down, have a broken padlock, or refuse outside checks. Open it and look.",
        )
      : good("It works.", `The site answered ${secs(time)}.`);
  const www = async ({ host, domain, time }) => {
    const bare = host.replace(/^www\./, "");
    if (bare !== domain) return good("Not needed here.", "This address isn’t typed with www.");
    const twin = host === bare ? `www.${bare}` : bare;
    if (!(await lives(twin)))
      return bad(`${twin} doesn’t open.`, "Anyone who types it gets an error.");
    if (time === null) return open("We couldn’t tell.", "The site didn’t answer us.");
    return (await opens(twin)) === null
      ? bad(`${twin} doesn’t open properly.`, `${host} does, so point one at the other.`)
      : good("Both ways in work.", `${bare}, with www and without.`);
  };
  const domain = async ({ domain: name, lent }) => {
    if (lent) return bad("It isn’t yours.", `This address belongs to ${name}. Get your own name.`);
    const d = await register(name);
    const end = new Date(d.events?.find((e) => e.eventAction === "expiration")?.eventDate ?? NaN);
    if (Number.isNaN(+end)) throw new Error("no date");
    const left = (end - Date.now()) / 864e5;
    if (left < 0) return bad("It ran out.", `${name} was paid until ${day.format(end)}.`);
    if (left < 45)
      return bad("It runs out soon.", `${name} is paid until ${day.format(end)}. Renew it.`);
    return good("It’s paid for.", `${name} is paid until ${day.format(end)}.`);
  };
  const email = async ({ domain: name, lent }) => {
    if (lent)
      return open("None here.", "You need your own name before you can have your own email.");
    const d = await dns(`_dmarc.${name}`, "TXT");
    const rule = d.Answer?.map((a) => a.data.replace(/"\s*"|"/g, "")).find((t) =>
      /^v=DMARC1\b/i.test(t),
    );
    const does = rule?.match(/;\s*p\s*=\s*(\w+)/i)?.[1].toLowerCase();
    if (does === "reject" || does === "quarantine")
      return good("Fakes are turned away.", `Inboxes know to stop fake email from ${name}.`);
    return bad(
      "Fakes can get through.",
      does === "none"
        ? `Inboxes only watch for fake email from ${name}.`
        : `Nothing tells inboxes to stop fake email from ${name}.`,
    );
  };
  const safety = async ({ host }) => {
    const r = await ask(
      `https://security.cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
      {
        headers: { accept: "application/dns-json" },
      },
    );
    const d = await r.json();
    if (d.Answer?.some((a) => a.data === "0.0.0.0"))
      return bad("It’s on a danger list.", "Some networks block it. Have it looked at today.");
    if (d.Status !== 0) throw new Error("no answer");
    return good("It isn’t flagged.", "Cloudflare’s list of dangerous sites doesn’t have it.");
  };
  const shrug = {
    padlock: open("We couldn’t tell.", "Try again in a minute."),
    www: open("We couldn’t tell.", "Try again in a minute."),
    domain: open(
      "We couldn’t read it.",
      "Not every register answers us. Ask whoever sold you the name.",
    ),
    email: open("We couldn’t tell.", "The records didn’t answer. Try again in a minute."),
    safety: open("We couldn’t tell.", "The list didn’t answer. Try again in a minute."),
  };

  /* ── showing ── */
  const set = (id, [state, found, todo] = ["", "", ""]) => {
    const b = beats[id];
    b.dataset.state = state;
    b.querySelector("b").textContent = found;
    b.querySelector("small").textContent = todo;
  };
  const clear = () => {
    Object.keys(beats).forEach((id) => set(id));
    next.hidden = true;
  };
  const tell = (text, wrong = false) => {
    msg.textContent = text;
    input.toggleAttribute("aria-invalid", wrong);
    if (wrong) input.focus();
  };
  const done = () => {
    box.classList.remove("busy");
    button.disabled = false;
  };
  /** A public website's name from whatever was typed, or "" */
  const read = (typed) => {
    try {
      const host = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`).hostname
        .toLowerCase()
        .replace(/\.$/, "");
      const fine =
        host.length < 254 &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(host);
      return fine &&
        !/\.(?:local|localhost|internal|test|invalid|example|onion|home|lan)$/.test(host)
        ? host
        : "";
    } catch {
      return "";
    }
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const host = read(input.value.trim());
    const mine = ++run;
    clear();
    if (!host) return tell("Type a website, like yourbusiness.com.", true);
    tell(`Listening to ${host}…`);
    box.classList.add("busy");
    button.disabled = true;
    try {
      const [up, name] = await Promise.all([lives(host), owner(host)]);
      if (mine !== run) return;
      if (!up) {
        done();
        return tell(`There’s no website at ${host}. Check the spelling.`, true);
      }
      const time = await opens(host);
      const site = { host, domain: name, time, lent: host !== name && LENT.test(host) };
      const tests = { padlock, www, domain, email, safety };
      const states = await Promise.all(
        Object.entries(tests).map(async ([id, test]) => {
          const result = await Promise.resolve(site)
            .then(test)
            .catch(() => shrug[id]);
          if (mine === run) set(id, result);
          return result[0];
        }),
      );
      if (mine !== run) return;
      const wrong = states.filter((s) => s === "bad").length;
      const unsure = states.includes("open");
      tell(
        wrong
          ? `${host} needs attention.`
          : unsure
            ? `Nothing wrong that we can see at ${host}.`
            : `${host} is healthy.`,
      );
      next.hidden = false;
      next.querySelector("[data-start]").hidden = !wrong;
    } catch {
      if (mine === run)
        tell("The public records didn’t answer. Check your connection and try again.");
    }
    if (mine === run) done();
  });
  input.addEventListener("input", () => input.removeAttribute("aria-invalid"));
})();

/* The same work, three ways. Names and lines are the ones on dznd.studio. */
const live = "https://dznd.studio";
const work = [
  {
    name: "eventOS",
    what: "Event operating system",
    home: "eventos-home",
    phone: "eventos-phone",
    href: `${live}/labs/eventos`,
  },
  {
    name: "XcroTrust",
    what: "Escrow payments",
    home: "xcro-home",
    phone: "xcro-phone",
    href: `${live}/studio/xcrotrust`,
  },
  {
    name: "Nutriflux",
    what: "AI nutrition companion",
    home: "nutri-home",
    phone: "nutri-phone",
    href: `${live}/studio/nutriflux`,
    stage: "#73b22b",
    on: "#07210a",
  },
  {
    name: "Elmina, in AR",
    what: "3D viewer and AR placement on the web",
    home: "elmina-home",
    phone: "elmina-phone",
    href: `${live}/labs/elmina-ar`,
  },
  {
    name: "Kilogbede Records",
    what: "Label platform and commerce",
    home: "krl-home",
    href: `${live}/studio/kilogbede-records`,
    stage: "#0f1626",
    on: "#fff",
  },
  {
    name: "Same House Records",
    what: "Label identity and website",
    home: "shr-home",
    phone: "shr-phone",
    href: `${live}/studio/same-house-records`,
    stage: "#c8001d",
    on: "#fff",
  },
  {
    name: "Brightside",
    what: "Ordering site, photo booth and events",
    home: "bright-home",
    phone: "bright-phone",
    href: "https://brightsidecorp.shop",
  },
  {
    name: "MOFE.live",
    what: "Release campaign site",
    home: "mofe-home",
    href: `${live}/studio/mofe-live`,
    stage: "#111",
    on: "#fff",
  },
  {
    name: "Kilo’s Kubicle",
    what: "E-commerce website",
    home: "kubicle-home",
    href: `${live}/studio/kilos-kubicle`,
    stage: "#fff",
    on: "#121212",
  },
  {
    name: "PEYN",
    what: "Token launch site",
    home: "peyn-home",
    phone: "peyn-phone",
    href: `${live}/studio/peyn`,
    stage: "#0d1b2e",
    on: "#fff",
  },
  {
    name: "DZND PLAY",
    what: "The house’s arcade",
    home: "play-shelf",
    href: `${live}/labs/dznd-play`,
  },
  {
    name: "Living Pages",
    what: "Augmented reality publishing",
    home: "living",
    tall: true,
    href: `${live}/labs/living-pages`,
  },
];
const src = (n) => `../img/${n}.webp`;

/* one: Elmina turns for real, and the rest fill the screen */
const tryIt = document.querySelector("#try");
const elmina = document.createElement("div");
elmina.className = "stage live";
elmina.style.cssText = "--stage:#fff;--on:#121212";
elmina.innerHTML = `<div class="act"><div><h3 class="name">Elmina</h3><p class="lede">3D viewer and AR placement on the web</p>
  <div class="do"><button type="button">Turn the castle</button></div>
  <a class="go" href="${live}/labs/elmina-ar"><span>Open Elmina</span></a></div>
  <div class="show wide"><img src="${src("elmina-home")}" alt="The model of Elmina Castle" loading="lazy" style="width:100%"></div></div>`;
elmina.querySelector("button").addEventListener("click", (e) => {
  const frame = document.createElement("iframe");
  frame.src = "https://drebuka.github.io/show/";
  frame.title = "Elmina, the live 3D model";
  elmina.querySelector(".show").append(frame);
  e.target.remove();
  frame.focus();
});
tryIt.append(elmina);
work
  .filter((w) => w.stage)
  .forEach((w) => {
    const el = document.createElement("div");
    el.className = "stage wide";
    el.style.cssText = `--stage:${w.stage};--on:${w.on}`;
    el.innerHTML = `<div class="act"><div><h3 class="name">${w.name}</h3><p class="lede">${w.what}</p>
      <a class="go" href="${w.href}"><span>Open ${w.name}</span></a></div>
      <div class="show"><img src="${src(w.home)}" alt="${w.name} on a laptop" loading="lazy">${
        w.phone
          ? `<img src="${src(w.phone)}" alt="${w.name} on a phone" loading="lazy">`
          : ""
      }</div></div>`;
    tryIt.append(el);
  });

/* two */
document.querySelector("#shelf .rail").innerHTML = work
  .map(
    (w) =>
      `<li><a href="${w.href}" draggable="false"><span class="pair"><img src="${src(w.home)}" alt="" class="${w.tall ? "tall" : ""}">${
        w.phone ? `<img class="p" src="${src(w.phone)}" alt="">` : ""
      }</span><b>${w.name}</b><span class="small">${w.what}</span></a></li>`,
  )
  .join("");

/* three */
const list = document.querySelector("#list ol");
const pane = document.querySelector("#list .pane");
list.innerHTML = work
  .map(
    (w) =>
      `<li><a href="${w.href}"><span class="name">${w.name}</span><span class="small">${w.what}</span></a></li>`,
  )
  .join("");
pane.innerHTML = work.map((w) => `<img src="${src(w.home)}" alt="">`).join("");
const rows = [...list.children];
const light = (i) => {
  rows.forEach((r, j) => r.classList.toggle("on", i === j));
  [...pane.children].forEach((p, j) => p.classList.toggle("on", i === j));
};
rows.forEach((r, i) => {
  r.addEventListener(
    "pointerenter",
    (e) => e.pointerType === "mouse" && light(i),
  );
  r.addEventListener("focusin", () => light(i));
});
const middle = new IntersectionObserver(
  (es) => es.forEach((e) => e.isIntersecting && light(rows.indexOf(e.target))),
  { rootMargin: "-50% 0px -49% 0px" },
);
rows.forEach((r) => middle.observe(r));
light(0);

/* switching between the three */
const ways = [...document.querySelectorAll(".way")];
const buttons = [...document.querySelectorAll("[data-way]")];
const open = (id) => {
  const to = ways.some((w) => w.id === id) ? id : "try";
  ways.forEach((w) => (w.hidden = w.id !== to));
  buttons.forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.way === to)),
  );
};
buttons.forEach((b) =>
  b.addEventListener("click", () => {
    history.replaceState(null, "", `#${b.dataset.way}`);
    open(b.dataset.way);
    scrollTo({ top: 0, behavior: "instant" });
  }),
);
open(location.hash.slice(1));

/* Applies office.js to any page: colours, text fields and the mark. */
(function () {
  const O = window.OFFICE;
  const root = document.documentElement.style;
  root.setProperty("--ink", O.colours.ink);
  root.setProperty("--paper", O.colours.paper);
  root.setProperty("--accent", O.colours.accent);

  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // The arch: the door of the office, open to the people it serves.
  function mark(opts) {
    const o = Object.assign({ fg: "var(--ink)", bg: "none", letters: O.initials }, opts);
    return `<svg viewBox="0 0 100 124" role="img" aria-label="${esc(O.title + " " + O.name)}">
      <path d="M12 116V52a38 38 0 0 1 76 0v64z" fill="${o.bg}" stroke="${o.fg}" stroke-width="3.2"/>
      <path d="M20 108V53a30 30 0 0 1 60 0v55" fill="none" stroke="${o.fg}" stroke-width="1.1"/>
      <text x="50" y="91" text-anchor="middle" font-family="'Libre Caslon Display', 'Libre Caslon Text', serif"
        font-size="36" letter-spacing="-1" fill="${o.fg}">${esc(o.letters)}</text>
      <rect x="40" y="112.5" width="20" height="7" fill="var(--accent)"/>
    </svg>`;
  }
  window.officeMark = mark;

  function fill(scope) {
    (scope || document).querySelectorAll("[data-o]").forEach((el) => {
      const v = el.dataset.o.split(".").reduce((a, k) => (a ? a[k] : ""), O);
      if (v !== undefined) el.textContent = v;
    });
    (scope || document).querySelectorAll("[data-mark]").forEach((el) => {
      const [fg, bg] = (el.dataset.mark || "").split(",");
      const opts = {};
      if (fg) opts.fg = fg;
      if (bg) opts.bg = bg;
      el.innerHTML = mark(opts);
    });
    (scope || document).querySelectorAll("[data-photo]").forEach((el) => {
      const src = O.photos[el.dataset.photo];
      if (el.tagName === "IMG") el.src = src;
      else el.style.backgroundImage = `url("${src}")`;
    });
    document.title = document.title.replace("{name}", `${O.title} ${O.name}`);
  }
  window.officeFill = fill;
  fill();
})();

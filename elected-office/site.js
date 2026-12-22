(function () {
  const O = window.OFFICE;
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  const towns = [...new Set(O.projects.map((p) => p.town))].sort();
  const options = (sel, first, items) => {
    sel.append(new Option(first, ""));
    items.forEach((t) => sel.append(new Option(t, t)));
  };
  options($("#f-town"), "All towns", towns);
  options($("#f-stage"), "All stages", O.stages);
  options($("#f-town2"), "Choose your town", [...new Set([...towns, ...O.tour.map((t) => t[1])])].sort());
  $("#f-town2").options[0].disabled = true;
  $("#f-town2").selectedIndex = 0;

  function project(p, i) {
    const li = el("li", "p");
    const fig = el("figure", p.photo ? "" : "none");
    if (p.photo) {
      const img = el("img");
      img.src = p.photo;
      img.alt = p.name;
      img.loading = "lazy";
      fig.append(img);
    } else fig.textContent = "Photos once work starts";
    li.append(fig);

    const body = el("div");
    body.append(el("h3", "", p.name), el("p", "town", p.town));
    const at = O.stages.indexOf(p.stage);
    const ladder = el("div", "ladder");
    ladder.setAttribute("role", "img");
    ladder.setAttribute("aria-label", `Stage: ${p.stage}`);
    const steps = el("div", "steps");
    O.stages.forEach((s, k) => {
      ladder.append(el("i", k < at ? "on" : k === at ? "now" : ""));
      steps.append(el("span", k === at ? "now" : "", s));
    });
    body.append(ladder, steps);

    const btn = el("button", "toggle", `Updates (${p.updates.length})`);
    btn.type = "button";
    const log = el("ol", "log");
    log.id = `log-${i}`;
    log.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", log.id);
    p.updates.forEach(([d, t]) => {
      const item = el("li");
      item.append(el("time", "", d), document.createTextNode(t));
      log.append(item);
    });
    btn.addEventListener("click", () => {
      log.hidden = !log.hidden;
      btn.setAttribute("aria-expanded", String(!log.hidden));
    });
    body.append(btn, log);
    li.append(body);

    const money = el("div", "money");
    money.append(el("b", "", p.budget), el("small", "", "Approved budget"));
    li.append(money);
    return li;
  }

  function render() {
    const town = $("#f-town").value;
    const stage = $("#f-stage").value;
    const list = $("#list");
    list.replaceChildren();
    O.projects.forEach((p, i) => {
      if ((!town || p.town === town) && (!stage || p.stage === stage)) list.append(project(p, i));
    });
    $("#empty").hidden = list.children.length > 0;
  }
  $("#f-town").addEventListener("change", render);
  $("#f-stage").addEventListener("change", render);
  render();

  O.tour.forEach(([d, t, v]) => {
    const li = el("li");
    li.append(el("time", "", d), el("b", "", t), el("span", "", v));
    $("#stops").append(li);
  });

  $("#form").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#sent").hidden = false;
    e.target.reset();
    $("#f-town2").selectedIndex = 0;
  });
})();

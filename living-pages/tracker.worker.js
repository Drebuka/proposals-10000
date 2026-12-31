import { PageTracker } from "./tracker-core.js";
const scope = self;
let tracker = null;
scope.onmessage = ({ data: m }) => {
  if (m.type === "page") {
    tracker = new PageTracker(m.page);
    scope.postMessage({ type: "ready" });
  } else if (m.type === "reset") tracker?.reset();
  else
    scope.postMessage({ type: "place", h: tracker?.step(m.frame)?.h ?? null });
};

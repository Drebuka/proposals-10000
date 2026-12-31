import { createElement as e } from "react";
import { createRoot } from "react-dom/client";
import { LivingPageExperience } from "./experience.js";
import { livingPages } from "./living-pages.js";
const pic = (src) => e("figure", null, e("img", { src, alt: "" }));
createRoot(document.getElementById("root")).render(
  e(LivingPageExperience, {
    page: livingPages[0],
    cover: pic("./cover.webp"),
    inside: pic("./inside.webp"),
  }),
);

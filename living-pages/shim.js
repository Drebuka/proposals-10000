import { createElement } from "react";
export default ({ href, ...p }) =>
  createElement("a", { href: "https://dznd.studio" + href, ...p });

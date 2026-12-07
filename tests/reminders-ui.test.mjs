import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../assets/reminders.js", import.meta.url), "utf8");
const scrollRule = source.match(/\.tg-reminder-scroll\{([^}]*)\}/);
if (!scrollRule) throw new Error("Reminder panel scroll CSS rule is missing.");

const declarations = scrollRule[1];
for (const required of [
  "pointer-events:auto",
  "min-height:0",
  "height:0",
  "flex:1 1 0%",
  "overflow-y:auto",
  "-webkit-overflow-scrolling:touch",
  "touch-action:pan-y"
]) {
  if (!declarations.includes(required)) {
    throw new Error("Reminder panel scroll rule is missing: " + required);
  }
}

const panelRule = source.match(/\.tg-reminder-dock\\{([^}]*)\\}/);
if (!panelRule || !panelRule[1].includes("height:min(52vh,540px)")) {
  throw new Error("Reminder dock does not constrain its height for scrolling.");
}
if (!source.includes('scroll.addEventListener("wheel"')) {
  throw new Error("Reminder panel wheel fallback is missing.");
}

const dockRule = source.match(/\.tg-reminder-dock\{([^}]*)\}/);
if (!dockRule || !dockRule[1].includes("pointer-events:none")) {
  throw new Error("Transparent dock click-through behavior was unexpectedly removed.");
}

console.log("Reminder panel scrolling and transparent click-through styles are valid.");

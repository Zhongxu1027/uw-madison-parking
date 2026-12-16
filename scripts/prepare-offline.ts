import { createHash } from "node:crypto";
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const dist = new URL("../dist/", import.meta.url);
copyFileSync(new URL("../node_modules/@fontsource-variable/inter/LICENSE", import.meta.url), new URL("inter-OFL.txt", dist));
const assets = [
  "index.html", "manifest.webmanifest", "campus.svg", "favicon.svg", "icon-192.png", "icon-512.png",
  ...readdirSync(new URL("assets/", dist)).sort().map(name => "assets/" + name),
];
// The scheduled Pages build changes parking.json often. That must never change
// the cache version or include live data in the offline app.
const template = readFileSync(new URL("./offline-worker.js", import.meta.url), "utf8");
const hash = createHash("sha256").update(template);
for (const file of assets) hash.update(file).update(readFileSync(new URL(file, dist)));
const version = hash.digest("hex").slice(0, 16);
const config = "const version = " + JSON.stringify(version) + ", assets = " + JSON.stringify(assets) + ";\n";
writeFileSync(new URL("sw.js", dist), config + template);

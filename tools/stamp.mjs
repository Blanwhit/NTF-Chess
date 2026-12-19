// Run this before every commit that changes a style or a script:  node tools/stamp.mjs
//
// Browsers keep the files of the site for ten minutes, each on its own. Right after an update, a new page
// could therefore get an old style or script. This writes a fingerprint of every file into its address
// ("index.css?v=1a2b3c4d"), so that a page only ever gets the files it was made for. Modules import each
// other by plain names, which the import map of the page translates.
//
// "node tools/stamp.mjs --check" only tells whether the pages are up to date.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = ["index.html", "multiplayer.html", "puzzles.html", ...readdirSync(join(ROOT, "auth")).map((name) => `auth/${name}`)];
const read = (file) => readFileSync(join(ROOT, file), "utf8");
const files = readdirSync(join(ROOT, "static"), { recursive: true }).map((name) => "static/" + name.replaceAll("\\", "/")).sort();

const versions = {};
for (const file of files.filter((name) => /\.(js|css)$/.test(name))) {
    const hash = createHash("sha256").update(read(file).replaceAll("\r\n", "\n")); // git may change the line ends
    // This one hands its version on to the recordings
    if (file.endsWith("/sound.js")) for (const name of files.filter((name) => name.endsWith(".mp3"))) hash.update(readFileSync(join(ROOT, name)));
    versions[file] = hash.digest("hex").slice(0, 8);
}

const imported = new Set();
for (const file in versions) {
    if (!file.endsWith(".js")) continue;
    for (const [, name] of read(file).matchAll(/\b(?:import|from)\s*\(?\s*"(\.[^"]+)"/g)) imported.add(posix.join(posix.dirname(file), name));
}

let changed = 0;
for (const page of PAGES) {
    const before = read(page), up = page.includes("/") ? "../" : "./";
    const map = Object.fromEntries([...imported].sort().map((file) => [up + file, `${up}${file}?v=${versions[file]}`]));
    let after = before.replace(/((?:src|href)=")((?:\.\.\/)?)(static\/[^"?]+\.(?:js|css))(?:\?v=\w+)?"/g, (_, start, folder, file) => {
        if (!versions[file]) throw new Error(`${page}: there is no ${file}`);
        return `${start}${folder}${file}?v=${versions[file]}"`;
    });
    if (/type="module"/.test(after)) {
        const line = `<script type="importmap">${JSON.stringify({ imports: map })}</script>`;
        // Has to come before the first module
        const old = /<script\s+type="importmap">.*?<\/script>/s; // an editor may have broken the line
        after = old.test(after) ? after.replace(old, () => line)
            : after.replace(/^([ \t]*)(<link)/m, (_, space, link) => `${space}${line}${before.includes("\r\n") ? "\r\n" : "\n"}${space}${link}`);
    }
    if (after === before) continue;
    changed++;
    if (!process.argv.includes("--check")) writeFileSync(join(ROOT, page), after);
}
if (process.argv.includes("--check") && changed) { console.log(`${changed} pages are out of date: run node tools/stamp.mjs`); process.exit(1); }
console.log(changed ? `${changed} pages updated` : "All pages are up to date");

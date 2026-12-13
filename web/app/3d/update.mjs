#!/usr/bin/env node
// Copies the Karviná 3D map/game (a static page: index.html + js/ data/ tex/ humans/) into public/3d, where the site
// serves it at /3d (the rewrite and cache headers are in app/3d/project.ts).
//
//   node app/3d/update.mjs [source folder]      (default: ~/Downloads/Karvina-3D-web)
//
// The source is the web build of the project (Karvina-3D/vytvor-web.py writes it). Files that are only for other
// hosting (.htaccess, _headers, the upload notes) are left out. The page's index.html gets <base href="/3d/">: its
// scripts and data use relative paths, and Next serves the page at /3d without a trailing slash, where relative paths
// would point at the site's root. Files no longer in the source are removed from public/3d, so that it matches.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dest = path.resolve(here, '..', '..', 'public', '3d');
const src = path.resolve(process.argv[2] || path.join(os.homedir(), 'Downloads', 'Karvina-3D-web'));
const SKIP = new Set(['.htaccess', '_headers', 'NAHRAT-NA-WEB.txt', '.DS_Store']);
const BASE = '<base href="/3d/">';

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error(`No index.html in ${src}. Give the folder of the web build (Karvina-3D-web).`);
  process.exit(1);
}

// everything in the source (relative paths), minus what is only for other hosting
const want = new Set();
(function walk(dir, rel) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), r);
    else if (e.isFile()) want.add(r);
  }
})(src, '');

let copied = 0, same = 0, removed = 0, bytes = 0;
for (const r of want) {
  const a = path.join(src, r), b = path.join(dest, r);
  let data = fs.readFileSync(a);
  if (r === 'index.html') {
    let html = data.toString('utf8');
    if (!html.includes(BASE)) html = html.replace(/<meta charset="utf-8">/i, (m) => m + '\n' + BASE);
    if (!html.includes(BASE)) { console.error('index.html: could not insert ' + BASE); process.exit(1); }
    data = Buffer.from(html, 'utf8');
  }
  bytes += data.length;
  if (fs.existsSync(b) && fs.readFileSync(b).equals(data)) { same++; continue; }
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.writeFileSync(b, data); copied++;
}
// files in public/3d that the source no longer has
if (fs.existsSync(dest)) (function walk(dir, rel) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name, p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p, r); if (!fs.readdirSync(p).length) fs.rmdirSync(p); }
    else if (!want.has(r)) { fs.unlinkSync(p); removed++; }
  }
})(dest, '');

console.log(`public/3d: ${copied} copied, ${same} unchanged, ${removed} removed; ${want.size} files, ${(bytes / 1048576).toFixed(1)} MB`);
const big = [...want].filter((r) => fs.statSync(path.join(dest, r)).size > 50 * 1048576);
if (big.length) console.warn('Over 50 MB (GitHub warns, refuses over 100 MB): ' + big.join(', '));

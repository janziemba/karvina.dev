#!/usr/bin/env node
// Makes the phone-sized copies of the façade photos of Karviná 3D: public/3d-lite/tex/facade/<same file names>, at most
// 1024 px wide. Run it after app/3d/update.mjs has copied a new build of the project into public/3d, then commit.
//
//   node app/3d/make-lite.mjs                                   (1024 px wide, public/3d-lite: Android and other phones)
//   node app/3d/make-lite.mjs --width 512 --out 3d-lite-512      (512 px wide, public/3d-lite-512: iPhone and iPod)
//
// Why: page/js/photos.js loads every façade picture (public/3d/tex/facade, 2048 px wide, up to 4520 px tall) as an
// uncompressed texture with mipmaps: 50 pictures are about 0.9 GB of GPU memory, which is more than a Safari tab on an
// iPhone survives (iOS then kills the tab without any error). app/3d/project.ts (through next.config.ts) hands these to phones instead of
// the full-size ones. The page itself is untouched: it asks for the same URLs, and nothing in it depends on the picture's
// size (the positions in the data are fractions of the picture).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '..', '..', 'public', '3d', 'tex', 'facade');
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const MAX_WIDTH = +arg('width', 1024);
const dest = path.resolve(here, '..', '..', 'public', arg('out', '3d-lite'), 'tex', 'facade');

if (!fs.existsSync(src)) {
  console.error(`No ${path.relative(process.cwd(), src)}. Copy the project first (node app/3d/update.mjs).`);
  process.exit(1);
}
fs.mkdirSync(dest, { recursive: true });

const files = fs.readdirSync(src).filter((f) => f.endsWith('.webp')).sort();
let made = 0, kept = 0, fullMB = 0, liteMB = 0, fullBytesGpu = 0, liteBytesGpu = 0;
for (const file of files) {
  const from = path.join(src, file), to = path.join(dest, file);
  const meta = await sharp(from).metadata();
  const w = Math.min(meta.width, MAX_WIDTH), h = Math.round((meta.height * w) / meta.width);
  fullBytesGpu += meta.width * meta.height * 4 * (4 / 3);
  liteBytesGpu += w * h * 4 * (4 / 3);
  fullMB += fs.statSync(from).size;
  if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= fs.statSync(from).mtimeMs) {
    kept++;
  } else {
    // Lanczos resize with the alpha channel kept (the façades are cut out with an alpha test).
    await sharp(from).resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: 85, alphaQuality: 100, effort: 5 }).toFile(to);
    made++;
  }
  liteMB += fs.statSync(to).size;
}

// the copies of pictures the build no longer has
let removed = 0;
for (const f of fs.readdirSync(dest)) if (!files.includes(f)) { fs.rmSync(path.join(dest, f)); removed++; }

const mb = (n) => (n / 1e6).toFixed(1);
console.log(`${files.length} pictures: ${made} made, ${kept} up to date, ${removed} removed.`);
console.log(`files ${mb(fullMB)} MB -> ${mb(liteMB)} MB; as textures with mipmaps about ${Math.round(fullBytesGpu / 1e6)} MB -> ${Math.round(liteBytesGpu / 1e6)} MB of GPU memory.`);

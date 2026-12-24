import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'assets', 'packs', 'index.json');

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
let errors = [];
let checkedPages = 0;
let checkedStickers = 0;

function checkSvgFile(relPath, { isColoringPage = false } = {}) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    errors.push(`Missing file: ${relPath}`);
    return;
  }
  const xml = fs.readFileSync(full, 'utf8');
  const xmlWithoutNs = xml.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
  if (/https?:\/\//i.test(xmlWithoutNs)) {
    errors.push(`External URL detected in ${relPath}`);
  }
  if (/<script\b/i.test(xml)) {
    errors.push(`Script tag detected in ${relPath}`);
  }
  if (!xml.includes('<svg ') || !xml.includes('</svg>')) {
    errors.push(`Invalid SVG structure in ${relPath}`);
  }

  if (isColoringPage) {
    checkedPages++;
    if (!xml.includes('viewBox="0 0 1200 900"')) {
      errors.push(`Coloring page missing viewBox="0 0 1200 900": ${relPath}`);
    }
    if (/fill="#(fff|ffffff|white)"/i.test(xml)) {
      errors.push(`Opaque white fill detected on coloring page: ${relPath}`);
    }
    const strokeMatches = [...xml.matchAll(/stroke-width="(\d+(?:\.\d+)?)"/g)];
    for (const m of strokeMatches) {
      if (parseFloat(m[1]) < 4) {
        errors.push(`Stroke width < 4px (${m[1]}) in ${relPath}`);
      }
    }
  }
}

for (const pack of manifest.packs) {
  checkSvgFile(pack.icon);
  for (const page of pack.pages) {
    checkSvgFile(page.src, { isColoringPage: true });
  }
  for (const sticker of pack.stickers) {
    checkedStickers++;
    checkSvgFile(sticker.src);
  }
}

checkSvgFile('assets/packs/mandala-starter.svg', { isColoringPage: true });

if (errors.length > 0) {
  console.error('SVG Pack Audit FAILED:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`SVG Pack Audit PASSED: ${checkedPages} coloring pages, ${checkedStickers} stickers, ${manifest.packs.length} theme icons verified.`);

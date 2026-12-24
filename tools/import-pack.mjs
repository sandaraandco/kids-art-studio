#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

/**
 * Bulk $0 Picture Pack Importer for Kids Art Studio.
 * Usage:
 *   node tools/import-pack.mjs --dir <folder-of-svgs-or-pngs> --id <pack-id> --title "<Pack Title>" [--color "#FFB703"] [--kind pages|stickers] [--max 250]
 *
 * Supports:
 * - OpenMoji black line-art SVGs (auto-scales 72x72 into centered 1200x900 outlines)
 * - FreeSVG / Openclipart / PublicDomainVectors / Wikimedia SVGs (sanitizes scripts/URLs, enforces 1200x900 viewBox & dark crisp strokes)
 * - Clean black-and-white PNG/JPG coloring sheets (copied into the pack and indexed)
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const PACKS_DIR = path.join(ROOT, 'assets', 'packs');
const MANIFEST_PATH = path.join(PACKS_DIR, 'index.json');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[k] = v;
    }
  }
  return args;
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom';
}

function prettifyTitle(filename) {
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 32)
    .trim() || 'Picture';
}

function sanitizeAndWrapSvg(rawSvg, { asSticker = false } = {}) {
  // Strip any script tags or external http(s) URLs except xmlns
  let cleaned = rawSvg
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '');

  const vbMatch = cleaned.match(/viewBox=["']([^"']+)["']/i);
  let vx = 0; let vy = 0; let vw = 72; let vh = 72;
  if (vbMatch) {
    const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite)) {
      [vx, vy, vw, vh] = nums;
    }
  } else {
    const wM = cleaned.match(/\bwidth=["'](\d+(?:\.\d+)?)/i);
    const hM = cleaned.match(/\bheight=["'](\d+(?:\.\d+)?)/i);
    if (wM && hM) {
      vw = parseFloat(wM[1]) || 800;
      vh = parseFloat(hM[1]) || 600;
    }
  }

  // Extract inner SVG body
  const openEnd = cleaned.indexOf('>');
  const closeStart = cleaned.lastIndexOf('</svg>');
  if (openEnd === -1 || closeStart === -1) return null;
  let inner = cleaned.slice(openEnd + 1, closeStart);

  // Guard against external URLs inside attributes
  inner = inner.replace(/https?:\/\/[^\s"'<>)]+/gi, '');

  if (asSticker) {
    const target = 200;
    const scale = Math.min((target * 0.86) / vw, (target * 0.86) / vh);
    const tx = (target - vw * scale) / 2 - vx * scale;
    const ty = (target - vh * scale) / 2 - vy * scale;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">\n  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">${inner}</g>\n</svg>\n`;
  }

  // Coloring page: center inside 1200x900 with generous margin and crisp dark outlines
  const scale = Math.min(1040 / vw, 760 / vh);
  const tx = (1200 - vw * scale) / 2 - vx * scale;
  const ty = (900 - vh * scale) / 2 - vy * scale;
  // Normalize OpenMoji/thin strokes up to >= 5px equivalent in 1200x900 space
  const normStroke = (5.5 / scale).toFixed(2);
  inner = inner
    .replace(/\bstroke="#000(?:000)?"/gi, 'stroke="#1A1A1A"')
    .replace(/\bstroke-width="[\d.]+"/gi, `stroke-width="${normStroke}"`);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900">\n  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})" stroke-linecap="round" stroke-linejoin="round">${inner}</g>\n</svg>\n`;
}

const args = parseArgs(process.argv.slice(2));
if (!args.dir) {
  console.error('Usage: node tools/import-pack.mjs --dir <folder> [--id my-pack] [--title "My Pack"] [--kind pages|stickers] [--max 250]');
  process.exit(1);
}

const srcDir = path.resolve(args.dir);
if (!fs.existsSync(srcDir)) {
  console.error(`Source folder not found: ${srcDir}`);
  process.exit(1);
}

const packId = slugify(args.id || path.basename(srcDir));
const packTitle = args.title || prettifyTitle(packId);
const packColor = args.color || '#4CC9F0';
const kind = args.kind === 'stickers' ? 'stickers' : 'pages';
const maxItems = Math.max(1, Number(args.max || 250));

const destPackDir = path.join(PACKS_DIR, packId);
const destSubDir = kind === 'stickers' ? path.join(destPackDir, 'stickers') : destPackDir;
fs.mkdirSync(destSubDir, { recursive: true });

const files = fs.readdirSync(srcDir)
  .filter((f) => /\.(svg|png|jpe?g|webp)$/i.test(f))
  .slice(0, maxItems);

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
let pack = manifest.packs.find((p) => p.id === packId);
if (!pack) {
  pack = {
    id: packId,
    title: packTitle,
    color: packColor,
    icon: `assets/packs/${packId}/icon.svg`,
    pages: [],
    stickers: []
  };
  manifest.packs.push(pack);
}

let imported = 0;
for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  const slug = slugify(path.basename(file, ext));
  const title = prettifyTitle(file);
  const srcPath = path.join(srcDir, file);

  if (ext === '.svg') {
    const raw = fs.readFileSync(srcPath, 'utf8');
    const normalized = sanitizeAndWrapSvg(raw, { asSticker: kind === 'stickers' });
    if (!normalized) continue;
    const outName = `${slug}.svg`;
    fs.writeFileSync(path.join(destSubDir, outName), normalized);
    const relSrc = kind === 'stickers'
      ? `assets/packs/${packId}/stickers/${outName}`
      : `assets/packs/${packId}/${outName}`;
    const targetList = kind === 'stickers' ? pack.stickers : pack.pages;
    if (!targetList.some((x) => x.src === relSrc)) {
      targetList.push({ id: `${packId}_${slug}`, title, src: relSrc });
    }
    imported++;
  } else {
    const outName = `${slug}${ext}`;
    fs.copyFileSync(srcPath, path.join(destSubDir, outName));
    const relSrc = kind === 'stickers'
      ? `assets/packs/${packId}/stickers/${outName}`
      : `assets/packs/${packId}/${outName}`;
    const targetList = kind === 'stickers' ? pack.stickers : pack.pages;
    if (!targetList.some((x) => x.src === relSrc)) {
      targetList.push({ id: `${packId}_${slug}`, title, src: relSrc });
    }
    imported++;
  }
}

// Create a default pack icon if missing
const iconFile = path.join(destPackDir, 'icon.svg');
if (!fs.existsSync(iconFile)) {
  const firstSvg = pack.pages.find((p) => p.src.endsWith('.svg')) || pack.stickers.find((s) => s.src.endsWith('.svg'));
  if (firstSvg) {
    fs.copyFileSync(path.join(ROOT, firstSvg.src), iconFile);
  } else {
    fs.copyFileSync(path.join(ROOT, 'assets', 'icons', 'studio-logo.svg'), iconFile);
  }
}

fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');

// Bump sw.js cache version so installed offline PWAs pick up new pack assets
const swPath = path.join(ROOT, 'sw.js');
const swText = fs.readFileSync(swPath, 'utf8');
const nextSw = swText.replace(/kids-art-studio-v(\d+)/, (_, n) => `kids-art-studio-v${Number(n) + 1}`);
if (nextSw !== swText) fs.writeFileSync(swPath, nextSw);

console.log(`Imported ${imported} ${kind} into pack "${packTitle}" (${packId}). Updated index.json and sw.js!`);

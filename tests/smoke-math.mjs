import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildRegionMask } from '../src/engine/regionLock.js';
import { scanlineFloodFill, hexToAbgr32 } from '../src/engine/floodFill.js';
import { convertRgbaToOutline } from '../src/engine/photoOutlineWorker.js';
import { matchBuddyQuestion } from '../src/engine/artBuddyIndex.js';

const ROOT = path.resolve(import.meta.dirname, '..');

// 1. Test RegionLock isolation & wall spiral nudge
{
  const W = 80;
  const H = 80;
  const lineart = new Uint32Array(W * H);
  const black = 0xFF1A1A1A;
  // Draw closed 40x40 box from (20,20) to (59,59) with 2px thick walls
  for (let y = 20; y <= 59; y++) {
    for (let x = 20; x <= 59; x++) {
      if (x <= 21 || x >= 58 || y <= 21 || y >= 58) {
        lineart[y * W + x] = black;
      }
    }
  }
  const outMask = new Uint8Array(W * H);
  const visited = new Uint8Array(W * H);
  const res = buildRegionMask({
    lineartPixels32: lineart,
    width: W,
    height: H,
    startX: 40,
    startY: 40,
    outMask,
    visited
  });

  assert.equal(res.ok, true);
  assert.equal(res.pixelCount, 36 * 36); // Interior 22..57 => 36x36
  // Confirm zero pixels outside box were masked
  assert.equal(outMask[5 * W + 5], 0);
  assert.equal(outMask[70 * W + 70], 0);

  // Test starting directly on wall (20, 40) nudges cleanly inside or outside without crashing
  const nudge = buildRegionMask({
    lineartPixels32: lineart,
    width: W,
    height: H,
    startX: 20,
    startY: 40,
    outMask,
    visited
  });
  assert.equal(nudge.ok, true);
}

// 2. Test Scanline FloodFill containment & tolerance
{
  const W = 60;
  const H = 60;
  const paint = new Uint32Array(W * H).fill(0xFFFFFFFF);
  const lineart = new Uint32Array(W * H);
  for (let i = 0; i < 60; i++) {
    lineart[15 * W + i] = 0xFF1A1A1A;
    lineart[45 * W + i] = 0xFF1A1A1A;
    lineart[i * W + 15] = 0xFF1A1A1A;
    lineart[i * W + 45] = 0xFF1A1A1A;
  }
  const visited = new Uint8Array(W * H);
  const fill = scanlineFloodFill({
    paintPixels32: paint,
    lineartPixels32: lineart,
    width: W,
    height: H,
    startX: 30,
    startY: 30,
    fillHex: '#FF595E',
    visited
  });
  assert.equal(fill.changed, true);
  assert.equal(fill.filledCount, 29 * 29);
  assert.equal(paint[30 * W + 30], hexToAbgr32('#FF595E'));
  assert.equal(paint[5 * W + 5], 0xFFFFFFFF); // Outside stays white
}

// 3. Test Photo-to-Outline Worker ('toy' edge detection + 'clean' coloring sheet preset)
{
  const W = 64;
  const H = 64;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const inside = x >= 16 && x <= 48 && y >= 16 && y <= 48;
      const val = inside ? 40 : 245;
      rgba[i] = val;
      rgba[i + 1] = val;
      rgba[i + 2] = val;
      rgba[i + 3] = 255;
    }
  }
  const toyOut = convertRgbaToOutline(rgba, W, H, { preset: 'toy', detail: 'medium', boldness: 'medium' });
  let opaqueEdges = 0;
  for (let i = 3; i < toyOut.length; i += 4) {
    if (toyOut[i] === 255) opaqueEdges++;
  }
  assert.ok(opaqueEdges > 50, 'Toy edge detector should produce opaque outline pixels');
  assert.equal(toyOut[3], 0, 'Corner white background must remain transparent');

  // Test 'clean' coloring page preset preserves dark strokes & strips paper
  const cleanOut = convertRgbaToOutline(rgba, W, H, { preset: 'clean', detail: 'medium', boldness: 'medium' });
  assert.equal(cleanOut[(30 * W + 30) * 4 + 3], 255);
  assert.equal(cleanOut[3], 0);
}

// 4. Test Art Buddy intent matching & honest unknown fallback
{
  const hit1 = matchBuddyQuestion('how do I stay inside the lines');
  assert.equal(hit1.matched, true);
  assert.equal(hit1.intent.target, 'lock');

  const hit2 = matchBuddyQuestion('turn a photo into coloring page');
  assert.equal(hit2.matched, true);
  assert.equal(hit2.intent.target, 'photo');

  const miss = matchBuddyQuestion('what is the weather on mars tomorrow');
  assert.equal(miss.matched, false);
}

// 5. Static $0, relative-path & no-alert compliance scan
{
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const codeFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(html|js|css)$/.test(entry.name)) codeFiles.push(full);
    }
  };
  walk(path.join(ROOT, 'src'));
  walk(path.join(ROOT, 'vendor'));
  codeFiles.push(path.join(ROOT, 'index.html'), path.join(ROOT, 'sw.js'));

  const packManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'packs', 'index.json'), 'utf8'));
  const packIndexRefs = new Set();
  for (const p of packManifest.packs) {
    if (p.icon) packIndexRefs.add(p.icon);
    for (const pg of p.pages || []) packIndexRefs.add(pg.src);
    for (const st of p.stickers || []) packIndexRefs.add(st.src);
  }

  const assetFiles = [];
  const walkAssets = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkAssets(full);
      else assetFiles.push(path.relative(ROOT, full).replace(/\\/g, '/'));
    }
  };
  walkAssets(path.join(ROOT, 'assets'));

  for (const relAsset of assetFiles) {
    assert.ok(
      swText.includes(`./${relAsset}`) || packIndexRefs.has(relAsset),
      `Missing asset ${relAsset} from sw.js CORE_ASSETS or packs/index.json`
    );
  }

  for (const file of codeFiles) {
    const txt = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    if (rel.startsWith('src/') || rel === 'index.html' || rel === 'sw.js') {
      assert.equal(/\b(alert|confirm|prompt)\s*\(/.test(txt), false, `Forbidden native dialog call in ${rel}`);
      assert.equal(/https?:\/\//i.test(txt.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), false, `External HTTP(S) URL found in ${rel}`);
    }
    if (rel.startsWith('src/') || rel.startsWith('vendor/')) {
      assert.ok(swText.includes(`./${rel}`), `Missing ${rel} from sw.js CORE_ASSETS`);
    }
  }
}

console.log('Engine, Art Buddy, Photo Outline, and Static $0 Compliance tests PASSED!');

import { CanvasStack } from './engine/canvasStack.js';
import { RegionLockController } from './engine/regionLock.js';
import { FloodFillTool } from './engine/floodFill.js';
import { StickerLayer } from './engine/stickers.js';
import { UndoManager } from './engine/undoManager.js';
import { PointerRouter } from './engine/pointerRouter.js';
import { SoundEffects } from './engine/sfx.js';
import { launchConfetti } from './engine/confetti.js';
import { GalleryDatabase } from './storage/galleryDb.js';
import { CatalogueModal } from './ui/catalogueModal.js';
import { PhotoWizardModal } from './ui/photoWizardModal.js';
import { GalleryModal } from './ui/galleryModal.js';
import { PrintModal } from './ui/printModal.js';
import { wireClearSheet } from './ui/clearSheet.js';
import { wireParentGate } from './ui/parentGateModal.js';
import { ArtBuddyModal } from './ui/artBuddyModal.js';

const CRAYON_SWATCHES = [
  { hex: '#FF595E', name: 'Berry Red' },
  { hex: '#FB5607', name: 'Tangerine' },
  { hex: '#FFB703', name: 'Marigold' },
  { hex: '#FFCA3A', name: 'Sunshine' },
  { hex: '#8AC926', name: 'Lime Green' },
  { hex: '#2A9D8F', name: 'Ocean Mint' },
  { hex: '#4CC9F0', name: 'Sky Blue' },
  { hex: '#1982C4', name: 'Cobalt' },
  { hex: '#4361EE', name: 'Royal Blue' },
  { hex: '#8338EC', name: 'Grape Purple' },
  { hex: '#C77DFF', name: 'Lavender' },
  { hex: '#FF70A6', name: 'Bubblegum' },
  { hex: '#A47148', name: 'Teddy Brown' },
  { hex: '#8D99AE', name: 'Silver' },
  { hex: '#1A1A1A', name: 'Midnight' },
  { hex: '#FFFFFF', name: 'Paper White' }
];

const TRACE_CYCLE = ['100', '50', '25', '0'];
const TRACE_LABELS = { '100': 'Lines 100%', '50': 'Trace 50%', '25': 'Trace 25%', '0': 'Hidden 0%' };

async function boot() {
  const stack = new CanvasStack();
  const sfx = new SoundEffects();
  const db = new GalleryDatabase();
  const regionLock = new RegionLockController(stack);
  const floodFill = new FloodFillTool(stack);

  const state = {
    tool: 'marker',
    size: 'm',
    color: '#FF595E',
    stayLocked: true,
    symmetryFold: 4,
    stampMode: false,
    currentPageId: null,
    currentTitle: 'My Drawing'
  };

  const statusPill = document.getElementById('statusPill');
  let statusTimer = 0;
  const showStatus = (msg) => {
    statusPill.textContent = msg;
    statusPill.classList.add('is-visible');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => statusPill.classList.remove('is-visible'), 2200);
  };

  const btnUndo = document.getElementById('btnUndo');
  const btnRedo = document.getElementById('btnRedo');

  let undoManager;
  const stickerLayer = new StickerLayer(stack, {
    onMutated: () => {
      undoManager?.pushSnapshot(false);
      scheduleAutoSave();
    }
  });

  undoManager = new UndoManager(stack, stickerLayer, {
    maxSteps: 25,
    onChange: ({ canUndo, canRedo }) => {
      btnUndo.disabled = !canUndo;
      btnRedo.disabled = !canRedo;
    }
  });

  let autoSaveTimer = 0;
  const scheduleAutoSave = () => {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(async () => {
      try {
        const paintBlob = await stack.canvasToPngBlob(stack.paintCanvas);
        const lineartBlob = stack.hasLineart ? await stack.canvasToPngBlob(stack.lineartCanvas) : null;
        await db.saveAutoSave({
          pageId: state.currentPageId,
          title: state.currentTitle,
          traceOpacityMode: stack.traceOpacityMode,
          paintBlob,
          lineartBlob,
          stickersJson: stickerLayer.serialize()
        });
      } catch {
        // Ignore transient storage errors
      }
    }, 3000);
  };

  new PointerRouter({
    paperFrame: document.getElementById('paperFrame'),
    canvasStack: stack,
    regionLock,
    floodFill,
    stickerLayer,
    undoManager,
    sfx,
    getState: () => state,
    onAutoSaveDirty: scheduleAutoSave
  });

  // --- Palette Swatches + Custom Rainbow Wheel ---
  const paletteTray = document.getElementById('paletteTray');
  const swatchButtons = [];
  for (const sw of CRAYON_SWATCHES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn';
    btn.style.backgroundColor = sw.hex;
    if (sw.hex === '#FFFFFF') {
      btn.style.borderColor = '#DDD4C3';
    }
    btn.setAttribute('aria-label', sw.name);
    btn.setAttribute('aria-pressed', String(sw.hex === state.color));
    btn.addEventListener('click', () => {
      state.color = sw.hex;
      if (state.tool === 'eraser' || state.tool === 'outline') {
        selectTool('marker');
      }
      swatchButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      sfx.swatchTap();
    });
    swatchButtons.push(btn);
    paletteTray.appendChild(btn);
  }

  const customWrap = document.createElement('label');
  customWrap.className = 'swatch-btn swatch-rainbow-btn';
  customWrap.setAttribute('aria-label', 'Custom Rainbow Color');
  customWrap.style.display = 'inline-flex';
  customWrap.style.alignItems = 'center';
  customWrap.style.justifyContent = 'center';
  customWrap.style.cursor = 'pointer';
  customWrap.textContent = '+';
  const colorInput = document.createElement('input');
  colorInput.type = 'color';
  colorInput.className = 'hidden-color-input';
  colorInput.value = state.color;
  colorInput.addEventListener('input', () => {
    state.color = colorInput.value;
    swatchButtons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    customWrap.style.borderColor = '#1A1A1A';
  });
  colorInput.addEventListener('change', () => sfx.swatchTap());
  customWrap.appendChild(colorInput);
  paletteTray.appendChild(customWrap);

  // --- Left Tools & Sizes ---
  const toolBtns = document.querySelectorAll('.tool-btn');
  const symmetryRow = document.getElementById('symmetryRow');
  const btnStampMode = document.getElementById('btnStampMode');

  function selectTool(toolName) {
    state.tool = toolName;
    state.stampMode = false;
    btnStampMode.setAttribute('aria-pressed', 'false');
    toolBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === toolName)));
    symmetryRow.hidden = toolName !== 'symmetry';
  }

  toolBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectTool(btn.dataset.tool);
      sfx.swatchTap();
    });
  });

  document.querySelectorAll('.sym-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.symmetryFold = Number(btn.dataset.sym);
      document.querySelectorAll('.sym-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      sfx.swatchTap();
      showStatus(`Mandala ${state.symmetryFold}x`);
    });
  });

  document.querySelectorAll('.size-btn[data-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.size = btn.dataset.size;
      document.querySelectorAll('.size-btn[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      sfx.swatchTap();
    });
  });

  // --- Top Bar Controls ---
  btnUndo.addEventListener('click', async () => {
    const ok = await undoManager.undo();
    if (ok) {
      sfx.undoBoing();
      scheduleAutoSave();
    }
  });

  btnRedo.addEventListener('click', async () => {
    const ok = await undoManager.redo();
    if (ok) {
      sfx.swatchTap();
      scheduleAutoSave();
    }
  });

  const btnLock = document.getElementById('btnStayLocked');
  const lockLabel = document.getElementById('lockLabel');
  btnLock.addEventListener('click', () => {
    state.stayLocked = !state.stayLocked;
    btnLock.setAttribute('aria-pressed', String(state.stayLocked));
    lockLabel.textContent = state.stayLocked ? 'Inside' : 'Free';
    sfx.swatchTap();
    showStatus(state.stayLocked ? 'Stay Inside Lines: ON' : 'Free Draw: ON');
  });

  const btnTrace = document.getElementById('btnTrace');
  const traceLabel = document.getElementById('traceLabel');
  btnTrace.addEventListener('click', () => {
    const idx = TRACE_CYCLE.indexOf(stack.traceOpacityMode);
    const next = TRACE_CYCLE[(idx + 1) % TRACE_CYCLE.length];
    stack.setTraceOpacityMode(next);
    traceLabel.textContent = TRACE_LABELS[next];
    sfx.swatchTap();
    scheduleAutoSave();
  });

  const btnSound = document.getElementById('btnSound');
  const soundLabel = document.getElementById('soundLabel');
  const syncSoundButton = () => {
    btnSound.setAttribute('aria-pressed', String(sfx.enabled));
    soundLabel.textContent = sfx.enabled ? 'Sound' : 'Muted';
  };
  syncSoundButton();
  btnSound.addEventListener('click', () => {
    sfx.setEnabled(!sfx.enabled);
    syncSoundButton();
    if (sfx.enabled) sfx.swatchTap();
  });

  // --- Catalogue Modal ---
  const catalogue = new CatalogueModal({
    sfx,
    onSelectBlank: async () => {
      stack.clearPaintToWhite();
      stack.clearLineart();
      stickerLayer.clearAll();
      stack.setTraceOpacityMode('100');
      traceLabel.textContent = TRACE_LABELS['100'];
      state.currentPageId = 'blank';
      state.currentTitle = 'Blank Paper';
      await undoManager.resetWithInitialSnapshot();
      scheduleAutoSave();
      showStatus('Blank Paper Ready!');
    },
    onSelectMandala: async () => {
      stack.clearPaintToWhite();
      stickerLayer.clearAll();
      await stack.loadLineartFromUrl('./assets/packs/mandala-starter.svg');
      stack.setTraceOpacityMode('100');
      traceLabel.textContent = TRACE_LABELS['100'];
      selectTool('symmetry');
      state.currentPageId = 'mandala';
      state.currentTitle = 'Symmetry Mandala';
      await undoManager.resetWithInitialSnapshot();
      scheduleAutoSave();
      showStatus('Symmetry Mandala Ready!');
    },
    onSelectPage: async (page) => {
      stack.clearPaintToWhite();
      stickerLayer.clearAll();
      await stack.loadLineartFromUrl(`./${page.src}`);
      stack.setTraceOpacityMode('100');
      traceLabel.textContent = TRACE_LABELS['100'];
      state.currentPageId = page.id;
      state.currentTitle = page.title;
      await undoManager.resetWithInitialSnapshot();
      scheduleAutoSave();
      showStatus(page.title);
    }
  });
  await catalogue.init();
  document.getElementById('btnPacks').addEventListener('click', () => catalogue.open());

  // --- Stickers & Custom Stamp Modal ---
  const stickerDialog = document.getElementById('stickerDialog');
  const stickerTabs = document.getElementById('stickerTabs');
  const stickerGrid = document.getElementById('stickerGrid');
  let activeStickerTab = 'all';
  let stickerRenderGen = 0;

  async function renderStickerModal() {
    const gen = ++stickerRenderGen;
    let customStamps = [];
    try {
      customStamps = await db.listCustomStamps();
    } catch {
      customStamps = [];
    }
    if (gen !== stickerRenderGen) return;

    stickerTabs.innerHTML = '';
    const tabs = [
      { id: 'all', title: 'All Stickers' },
      ...catalogue.manifest.packs.map((p) => ({ id: p.id, title: p.title })),
      { id: 'custom', title: `My Stamps (${customStamps.length})` }
    ];

    for (const t of tabs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(activeStickerTab === t.id));
      b.textContent = t.title;
      b.addEventListener('click', () => {
        activeStickerTab = t.id;
        sfx.swatchTap();
        renderStickerModal();
      });
      stickerTabs.appendChild(b);
    }

    stickerGrid.innerHTML = '';
    const pickSticker = async (src) => {
      stickerDialog.close();
      if (state.stampMode) {
        stickerLayer.activeStampSrc = src;
        sfx.sparkle();
        showStatus('Tap anywhere to Stamp!');
      } else {
        await stickerLayer.addSticker(src);
        sfx.sparkle();
        undoManager.pushSnapshot(false);
        scheduleAutoSave();
      }
    };

    if (activeStickerTab === 'custom') {
      if (!customStamps.length) {
        const p = document.createElement('p');
        p.textContent = 'Draw something cool and tap "Make My Stamp" to save your own sticker!';
        p.style.gridColumn = '1 / -1';
        stickerGrid.appendChild(p);
        return;
      }
      for (const st of customStamps) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'pick-card';
        const img = document.createElement('img');
        img.src = st.src;
        img.alt = st.title;
        const lbl = document.createElement('span');
        lbl.className = 'btn-label';
        lbl.textContent = st.title;
        card.append(img, lbl);
        card.addEventListener('click', () => pickSticker(st.src));
        stickerGrid.appendChild(card);
      }
      return;
    }

    const packs = activeStickerTab === 'all'
      ? catalogue.manifest.packs
      : catalogue.manifest.packs.filter((p) => p.id === activeStickerTab);

    for (const p of packs) {
      for (const s of p.stickers) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'pick-card';
        const img = document.createElement('img');
        img.src = `./${s.src}`;
        img.alt = s.title;
        const lbl = document.createElement('span');
        lbl.className = 'btn-label';
        lbl.textContent = s.title;
        card.append(img, lbl);
        card.addEventListener('click', () => pickSticker(`./${s.src}`));
        stickerGrid.appendChild(card);
      }
    }
  }

  function openStickerPicker() {
    if (!stickerDialog.open) stickerDialog.showModal();
    renderStickerModal();
  }

  document.getElementById('btnStickers').addEventListener('click', () => {
    state.stampMode = false;
    btnStampMode.setAttribute('aria-pressed', 'false');
    openStickerPicker();
  });

  document.getElementById('btnMakeMyStamp').addEventListener('click', async () => {
    const dataUrl = stickerLayer.createCustomStampDataUrl();
    if (!dataUrl) {
      showStatus('Draw something first to make a stamp!');
      return;
    }
    await db.saveCustomStamp(dataUrl, 'My Stamp');
    stickerLayer.activeStampSrc = dataUrl;
    activeStickerTab = 'custom';
    sfx.celebrateSave();
    launchConfetti(stack.confettiCanvas);
    await renderStickerModal();
    showStatus('Custom Stamp Saved!');
  });

  btnStampMode.addEventListener('click', () => {
    state.stampMode = !state.stampMode;
    btnStampMode.setAttribute('aria-pressed', String(state.stampMode));
    sfx.swatchTap();
    if (state.stampMode) {
      openStickerPicker();
      showStatus('Pick a stamp, then tap paper!');
    } else {
      showStatus('Stamp Mode OFF');
    }
  });

  // --- Photo-to-Outline & Clean PNG Converter ---
  const printModal = new PrintModal({ canvasStack: stack, sfx });
  const photoWizard = new PhotoWizardModal({
    sfx,
    onApplyLineart: async (outlineImageData) => {
      stack.clearPaintToWhite();
      stickerLayer.clearAll();
      stack.loadLineartImageData(outlineImageData);
      stack.setTraceOpacityMode('100');
      traceLabel.textContent = TRACE_LABELS['100'];
      state.currentPageId = `photo_${Date.now()}`;
      state.currentTitle = 'My Photo Coloring';
      await undoManager.resetWithInitialSnapshot();
      scheduleAutoSave();
      showStatus('Photo Ready to Color!');
    },
    onPrintOutline: (dataUrl) => {
      photoWizard.dialog.close();
      printModal.triggerPrint(dataUrl);
    }
  });

  document.getElementById('btnPhoto').addEventListener('click', () => photoWizard.open());

  // Desktop drag-and-drop image import
  const appShell = document.getElementById('appShell');
  appShell.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
  });
  appShell.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      e.preventDefault();
      photoWizard.open(file);
    }
  });

  // --- Save & Gallery ---
  const galleryModal = new GalleryModal({
    galleryDb: db,
    sfx,
    onOpenArtwork: async (item) => {
      stack.clearPaintToWhite();
      stack.clearLineart();
      stickerLayer.clearAll();
      if (item.paintBlob) await stack.loadBlobToCanvas(item.paintBlob, stack.paintCtx);
      if (item.lineartBlob) {
        await stack.loadBlobToCanvas(item.lineartBlob, stack.lineartCtx);
        stack.refreshLineartCache();
      }
      await stickerLayer.restore(item.stickersJson || '[]');
      state.currentPageId = item.pageId || item.id;
      state.currentTitle = item.title || 'My Drawing';
      await undoManager.resetWithInitialSnapshot();
      scheduleAutoSave();
      showStatus(`Opened ${state.currentTitle}`);
    }
  });

  document.getElementById('btnSave').addEventListener('click', async () => {
    const paintBlob = await stack.canvasToPngBlob(stack.paintCanvas);
    const lineartBlob = stack.hasLineart ? await stack.canvasToPngBlob(stack.lineartCanvas) : null;
    const thumbDataUrl = stack.makeThumbnailDataUrl();
    const id = `art_${Date.now()}`;
    await db.saveToGallery({
      id,
      title: state.currentTitle || 'My Drawing',
      pageId: state.currentPageId,
      paintBlob,
      lineartBlob,
      stickersJson: stickerLayer.serialize(),
      thumbDataUrl
    });
    sfx.celebrateSave();
    launchConfetti(stack.confettiCanvas);
    showStatus('Saved to Gallery!');
  });

  document.getElementById('btnGallery').addEventListener('click', () => galleryModal.open());
  document.getElementById('btnPrint').addEventListener('click', () => printModal.open());

  wireClearSheet({
    btnClear: document.getElementById('btnClear'),
    onConfirmClear: async () => {
      stack.clearPaintToWhite();
      stickerLayer.clearAll();
      sfx.undoBoing();
      await undoManager.pushSnapshot(false);
      scheduleAutoSave();
      showStatus('Fresh page! (Undo if needed)');
    }
  });

  wireParentGate({
    btnParentGate: document.getElementById('btnParentGate'),
    galleryDb: db,
    canvasStack: stack,
    onStatus: showStatus,
    sfx
  });

  const artBuddy = new ArtBuddyModal({ sfx });
  document.getElementById('btnBuddy').addEventListener('click', () => artBuddy.open());

  // --- modern-web-guidance Dialog Fallbacks (closedby + stale returnValue reset) ---
  const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.addEventListener('close', () => { dlg.returnValue = ''; });
    if (!supportsClosedBy && dlg.getAttribute('closedby') === 'any') {
      let pressedOut = false;
      const isOut = (e) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dlg.addEventListener('pointerdown', (e) => { pressedOut = isOut(e); });
      dlg.addEventListener('pointerup', (e) => { if (pressedOut && isOut(e)) dlg.close(); });
    }
  }

  // --- Restore Previous Work or Launch Today's Featured Page ---
  let restored = false;
  try {
    const saved = await db.loadAutoSave();
    if (saved && saved.paintBlob) {
      await stack.loadBlobToCanvas(saved.paintBlob, stack.paintCtx);
      if (saved.lineartBlob) {
        await stack.loadBlobToCanvas(saved.lineartBlob, stack.lineartCtx);
        stack.refreshLineartCache();
      }
      await stickerLayer.restore(saved.stickersJson || '[]');
      if (saved.traceOpacityMode) {
        stack.setTraceOpacityMode(saved.traceOpacityMode);
        traceLabel.textContent = TRACE_LABELS[saved.traceOpacityMode] || 'Lines 100%';
      }
      state.currentPageId = saved.pageId || null;
      state.currentTitle = saved.title || 'My Drawing';
      restored = true;
    }
  } catch {
    restored = false;
  }

  if (!restored && catalogue.featuredPack?.pages?.[0]) {
    const starter = catalogue.featuredPack.pages[0];
    await stack.loadLineartFromUrl(`./${starter.src}`);
    state.currentPageId = starter.id;
    state.currentTitle = starter.title;
  }

  await undoManager.resetWithInitialSnapshot();

  // --- Service Worker Registration (+ ?dev=1 & localhost live-edit support) ---
  if ('serviceWorker' in navigator) {
    try {
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      });
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      reg.update().catch(() => {});
      const isDev = new URLSearchParams(window.location.search).has('dev');
      const sendDev = (sw) => sw?.postMessage({ type: 'SET_DEV_BYPASS', enabled: isDev });
      if (reg.active) sendDev(reg.active);
      navigator.serviceWorker.ready.then((r) => sendDev(r.active));
    } catch {
      // Non-fatal in private browsing or file://
    }
  }
}

boot();

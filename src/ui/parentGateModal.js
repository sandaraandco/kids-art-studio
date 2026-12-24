import { exportBackupJson, importBackupJson, downloadBlobFile } from '../storage/backupCodec.js';

export function wireParentGate({ btnParentGate, galleryDb, canvasStack, onStatus, sfx }) {
  const ring = document.getElementById('parentHoldRing');
  const dialog = document.getElementById('parentDialog');
  const quotaText = document.getElementById('storageQuotaText');
  const btnBackup = document.getElementById('btnBackupJson');
  const restoreInput = document.getElementById('restoreJsonInput');
  const btnExportPng = document.getElementById('btnExportPng');
  const btnClearAll = document.getElementById('btnClearAllGallery');

  let holdStart = 0;
  let rafId = 0;
  const HOLD_MS = 2000;

  const stopHold = () => {
    cancelAnimationFrame(rafId);
    holdStart = 0;
    ring.style.setProperty('--hold-pct', '0%');
  };

  const stepHold = (ts) => {
    if (!holdStart) return;
    const elapsed = ts - holdStart;
    const pct = Math.min(100, (elapsed / HOLD_MS) * 100);
    ring.style.setProperty('--hold-pct', `${pct}%`);
    if (elapsed >= HOLD_MS) {
      stopHold();
      openParentCorner();
      return;
    }
    rafId = requestAnimationFrame(stepHold);
  };

  async function openParentCorner() {
    sfx.sparkle();
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
        const quotaMb = ((est.quota || 0) / (1024 * 1024)).toFixed(0);
        quotaText.textContent = `Offline Storage Used: ${usedMb} MB of ${quotaMb} MB available`;
      } catch {
        quotaText.textContent = 'Offline storage active (IndexedDB)';
      }
    }
    dialog.showModal();
  }

  btnParentGate.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    holdStart = performance.now();
    rafId = requestAnimationFrame(stepHold);
  });
  btnParentGate.addEventListener('pointerup', stopHold);
  btnParentGate.addEventListener('pointercancel', stopHold);
  btnParentGate.addEventListener('pointerleave', stopHold);

  // Keyboard accessibility shortcut (Space/Enter on focused button)
  btnParentGate.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openParentCorner();
    }
  });

  btnBackup.addEventListener('click', async () => {
    await exportBackupJson(galleryDb);
    onStatus('Gallery backup saved!');
  });

  restoreInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await importBackupJson(file, galleryDb);
      onStatus(`Restored ${count} artwork(s)!`);
    } catch {
      onStatus('That file is not a Kids Art Studio backup.');
    }
    restoreInput.value = '';
  });

  btnExportPng.addEventListener('click', async () => {
    const comp = canvasStack.exportCompositeCanvas();
    const blob = await canvasStack.canvasToPngBlob(comp);
    await downloadBlobFile(blob, `kids-art-${Date.now()}.png`, 'image/png');
    onStatus('PNG downloaded!');
  });

  btnClearAll.addEventListener('click', async () => {
    await galleryDb.clearAllGallery();
    quotaText.textContent = 'All saved gallery items cleared.';
    onStatus('Gallery cleared.');
  });
}

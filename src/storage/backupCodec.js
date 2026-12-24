function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl) {
  const resp = await fetch(dataUrl);
  return resp.blob();
}

export async function downloadBlobFile(blob, filename, mime = 'application/octet-stream') {
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: filename, accept: { [mime]: [`.${filename.split('.').pop()}`] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function exportBackupJson(galleryDb) {
  const items = await galleryDb.exportAllGalleryRaw();
  const stamps = await galleryDb.listCustomStamps();
  const serialized = [];
  for (const item of items) {
    serialized.push({
      id: item.id,
      title: item.title,
      updatedAt: item.updatedAt,
      pageId: item.pageId,
      thumbDataUrl: item.thumbDataUrl,
      stickersJson: item.stickersJson,
      paintDataUrl: item.paintBlob ? await blobToDataUrl(item.paintBlob) : null,
      lineartDataUrl: item.lineartBlob ? await blobToDataUrl(item.lineartBlob) : null
    });
  }
  const payload = {
    app: 'kids-art-studio',
    version: 1,
    exportedAt: new Date().toISOString(),
    gallery: serialized,
    customStamps: stamps
  };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  await downloadBlobFile(blob, `kids-art-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
}

export async function importBackupJson(file, galleryDb) {
  const text = await file.text();
  const payload = JSON.parse(text);
  if (!payload || payload.app !== 'kids-art-studio' || !Array.isArray(payload.gallery)) {
    throw new Error('Invalid Kids Art Studio backup file.');
  }
  let imported = 0;
  for (const item of payload.gallery) {
    const paintBlob = item.paintDataUrl ? await dataUrlToBlob(item.paintDataUrl) : null;
    const lineartBlob = item.lineartDataUrl ? await dataUrlToBlob(item.lineartDataUrl) : null;
    await galleryDb.saveToGallery({
      id: item.id || `imp_${Date.now()}_${imported}`,
      title: item.title || 'Restored Art',
      updatedAt: item.updatedAt || Date.now(),
      pageId: item.pageId || null,
      thumbDataUrl: item.thumbDataUrl || '',
      stickersJson: item.stickersJson || '[]',
      paintBlob,
      lineartBlob
    });
    imported++;
  }
  if (Array.isArray(payload.customStamps)) {
    for (const s of payload.customStamps) {
      if (s.src) await galleryDb.saveCustomStamp(s.src, s.title || 'My Stamp');
    }
  }
  return imported;
}

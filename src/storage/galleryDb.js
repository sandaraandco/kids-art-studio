const DB_NAME = 'kids_art_studio_db';
const DB_VERSION = 1;
const MAX_GALLERY_SLOTS = 50;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('workspace')) {
        db.createObjectStore('workspace', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('gallery')) {
        const g = db.createObjectStore('gallery', { keyPath: 'id' });
        g.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('customStamps')) {
        const s = db.createObjectStore('customStamps', { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export class GalleryDatabase {
  constructor() {
    this.dbPromise = openDb();
  }

  async saveAutoSave(record) {
    const db = await this.dbPromise;
    const tx = db.transaction('workspace', 'readwrite');
    tx.objectStore('workspace').put({ id: 'autoSave', ...record, updatedAt: Date.now() });
    await txDone(tx);
  }

  async loadAutoSave() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readonly');
      const req = tx.objectStore('workspace').get('autoSave');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async listGalleryThumbnails() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('gallery', 'readonly');
      const req = tx.objectStore('gallery').getAll();
      req.onsuccess = () => {
        const items = (req.result || [])
          .map(({ id, title, updatedAt, pageId, thumbDataUrl }) => ({
            id,
            title,
            updatedAt,
            pageId,
            thumbDataUrl
          }))
          .sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async getGalleryItem(id) {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('gallery', 'readonly');
      const req = tx.objectStore('gallery').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async saveToGallery(item) {
    const db = await this.dbPromise;
    const existing = await this.listGalleryThumbnails();
    const tx = db.transaction('gallery', 'readwrite');
    const store = tx.objectStore('gallery');
    // Enforce 50-slot SM-T580 cap by pruning oldest if adding a brand-new item over limit
    if (!existing.some((e) => e.id === item.id) && existing.length >= MAX_GALLERY_SLOTS) {
      const toRemove = existing.slice(MAX_GALLERY_SLOTS - 1);
      for (const old of toRemove) {
        store.delete(old.id);
      }
    }
    store.put({ ...item, updatedAt: Date.now() });
    await txDone(tx);
  }

  async deleteGalleryItem(id) {
    const db = await this.dbPromise;
    const tx = db.transaction('gallery', 'readwrite');
    tx.objectStore('gallery').delete(id);
    await txDone(tx);
  }

  async clearAllGallery() {
    const db = await this.dbPromise;
    const tx = db.transaction('gallery', 'readwrite');
    tx.objectStore('gallery').clear();
    await txDone(tx);
  }

  async exportAllGalleryRaw() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('gallery', 'readonly');
      const req = tx.objectStore('gallery').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async saveCustomStamp(dataUrl, title = 'My Stamp') {
    const db = await this.dbPromise;
    const tx = db.transaction('customStamps', 'readwrite');
    const id = `custom_${Date.now()}`;
    tx.objectStore('customStamps').put({ id, title, src: dataUrl, createdAt: Date.now() });
    await txDone(tx);
    return id;
  }

  async listCustomStamps() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('customStamps', 'readonly');
      const req = tx.objectStore('customStamps').getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.createdAt - a.createdAt));
      req.onerror = () => reject(req.error);
    });
  }

  async deleteCustomStamp(id) {
    const db = await this.dbPromise;
    const tx = db.transaction('customStamps', 'readwrite');
    tx.objectStore('customStamps').delete(id);
    await txDone(tx);
  }
}

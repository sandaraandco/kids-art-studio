import { downloadBlobFile } from '../storage/backupCodec.js';

export class GalleryModal {
  constructor({ galleryDb, onOpenArtwork, sfx }) {
    this.dialog = document.getElementById('galleryDialog');
    this.gridEl = document.getElementById('galleryGrid');
    this.countEl = document.getElementById('galleryCount');
    this.db = galleryDb;
    this.onOpenArtwork = onOpenArtwork;
    this.sfx = sfx;
  }

  async open() {
    await this.render();
    this.dialog.showModal();
  }

  async render() {
    const items = await this.db.listGalleryThumbnails();
    this.countEl.textContent = `${items.length} / 50`;
    this.gridEl.innerHTML = '';

    if (!items.length) {
      const p = document.createElement('p');
      p.textContent = 'No saved drawings yet! Tap Save when you finish a picture.';
      p.style.gridColumn = '1 / -1';
      p.style.fontWeight = '700';
      this.gridEl.appendChild(p);
      return;
    }

    for (const meta of items) {
      const card = document.createElement('div');
      card.className = 'pick-card';

      const img = document.createElement('img');
      img.src = meta.thumbDataUrl || './assets/icons/studio-logo.svg';
      img.alt = meta.title || 'Saved drawing';
      img.loading = 'lazy';

      const title = document.createElement('span');
      title.className = 'btn-label';
      title.textContent = meta.title || 'My Drawing';

      const row = document.createElement('div');
      row.style.display = 'grid';
      row.style.gridTemplateColumns = '1fr 1fr';
      row.style.gap = '6px';
      row.style.width = '100%';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.style.gridColumn = '1 / -1';
      openBtn.className = 'btn-primary-lg';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', async () => {
        const full = await this.db.getGalleryItem(meta.id);
        if (full) {
          this.sfx.swatchTap();
          this.dialog.close();
          await this.onOpenArtwork(full);
        }
      });

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.setAttribute('aria-label', `Download ${meta.title || 'drawing'} as PNG`);
      dlBtn.textContent = 'PNG';
      dlBtn.addEventListener('click', async () => {
        const full = await this.db.getGalleryItem(meta.id);
        if (full && full.paintBlob) {
          await downloadBlobFile(full.paintBlob, `${(meta.title || 'drawing').replace(/\s+/g, '-')}.png`, 'image/png');
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-danger-soft';
      delBtn.setAttribute('aria-label', `Delete ${meta.title || 'drawing'}`);
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        this.sfx.undoBoing();
        await this.db.deleteGalleryItem(meta.id);
        await this.render();
      });

      row.append(openBtn, dlBtn, delBtn);
      card.append(img, title, row);
      this.gridEl.appendChild(card);
    }
  }
}

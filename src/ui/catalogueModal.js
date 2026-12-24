export class CatalogueModal {
  constructor({ onSelectBlank, onSelectMandala, onSelectPage, sfx }) {
    this.dialog = document.getElementById('catalogueDialog');
    this.tabsEl = document.getElementById('themeTabs');
    this.gridEl = document.getElementById('pageGrid');
    this.featuredTitle = document.getElementById('featuredTitle');
    this.featuredSub = document.getElementById('featuredSub');
    this.btnJumpFeatured = document.getElementById('btnJumpFeatured');
    this.btnSurprise = document.getElementById('btnSurpriseMe');

    this.onSelectBlank = onSelectBlank;
    this.onSelectMandala = onSelectMandala;
    this.onSelectPage = onSelectPage;
    this.sfx = sfx;

    this.manifest = { packs: [] };
    this.activeTab = 'all';
    this.featuredPack = null;

    this.btnJumpFeatured.addEventListener('click', () => {
      if (this.featuredPack) {
        this.activeTab = this.featuredPack.id;
        this.render();
      }
    });

    this.btnSurprise.addEventListener('click', () => {
      const allPages = this.manifest.packs.flatMap((p) => p.pages);
      if (!allPages.length) return;
      const pick = allPages[Math.floor(Math.random() * allPages.length)];
      this.sfx.sparkle();
      this.dialog.close();
      this.onSelectPage(pick);
    });
  }

  async init() {
    const resp = await fetch('./assets/packs/index.json');
    this.manifest = await resp.json();
    if (this.manifest.packs.length) {
      const dayIdx = Math.floor(Date.now() / 86400000) % this.manifest.packs.length;
      this.featuredPack = this.manifest.packs[dayIdx];
      document.documentElement.style.setProperty('--featured-accent', this.featuredPack.color || '#FFB703');
      this.featuredTitle.textContent = `Today's Theme: ${this.featuredPack.title}`;
      this.featuredSub.textContent = 'Rotates daily — or pick any theme tab below!';
      this.activeTab = this.featuredPack.id;
    }
    this.render();
  }

  open() {
    this.render();
    this.dialog.showModal();
  }

  render() {
    this.tabsEl.innerHTML = '';

    const makeTab = (id, label, iconSrc = null) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(this.activeTab === id));
      btn.style.flexDirection = 'row';
      btn.style.gap = '6px';
      if (iconSrc) {
        const img = document.createElement('img');
        img.src = `./${iconSrc}`;
        img.alt = '';
        img.style.width = '28px';
        img.style.height = '28px';
        btn.appendChild(img);
      }
      const span = document.createElement('span');
      span.textContent = label;
      btn.appendChild(span);
      btn.addEventListener('click', () => {
        this.sfx.swatchTap();
        this.activeTab = id;
        this.render();
      });
      this.tabsEl.appendChild(btn);
    };

    makeTab('all', 'All Packs');
    for (const pack of this.manifest.packs) {
      const badge = this.featuredPack && pack.id === this.featuredPack.id ? `★ ${pack.title}` : pack.title;
      makeTab(pack.id, badge, pack.icon);
    }

    this.gridEl.innerHTML = '';

    // Always keep Blank Paper and Symmetry Mandala 1 tap away!
    this.appendStarterCard('Blank Paper', './assets/icons/studio-logo.svg', () => {
      this.sfx.swatchTap();
      this.dialog.close();
      this.onSelectBlank();
    });

    this.appendStarterCard('Symmetry Mandala', './assets/packs/mandala-starter.svg', () => {
      this.sfx.sparkle();
      this.dialog.close();
      this.onSelectMandala();
    });

    const visiblePacks = this.activeTab === 'all'
      ? this.manifest.packs
      : this.manifest.packs.filter((p) => p.id === this.activeTab);

    for (const pack of visiblePacks) {
      for (const page of pack.pages) {
        this.appendStarterCard(page.title, `./${page.src}`, () => {
          this.sfx.swatchTap();
          this.dialog.close();
          this.onSelectPage(page);
        });
      }
    }
  }

  appendStarterCard(title, imgSrc, onPick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pick-card';
    const img = document.createElement('img');
    img.src = imgSrc;
    img.alt = title;
    img.width = 120;
    img.height = 90;
    const span = document.createElement('span');
    span.className = 'btn-label';
    span.textContent = title;
    btn.append(img, span);
    btn.addEventListener('click', onPick);
    this.gridEl.appendChild(btn);
  }
}

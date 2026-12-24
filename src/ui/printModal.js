export class PrintModal {
  constructor({ canvasStack, sfx }) {
    this.dialog = document.getElementById('printDialog');
    this.printImg = document.getElementById('printSheetImg');
    this.btnPrintArt = document.getElementById('btnPrintArt');
    this.btnPrintBlank = document.getElementById('btnPrintBlank');
    this.stack = canvasStack;
    this.sfx = sfx;

    this.btnPrintArt.addEventListener('click', () => {
      const comp = this.stack.exportCompositeCanvas({ includePaint: true, includeStickers: true, includeLineart: true });
      this.triggerPrint(comp.toDataURL('image/png'));
    });

    this.btnPrintBlank.addEventListener('click', () => {
      const comp = this.stack.exportCompositeCanvas({ includePaint: false, includeStickers: false, includeLineart: true });
      this.triggerPrint(comp.toDataURL('image/png'));
    });
  }

  open() {
    this.dialog.showModal();
  }

  triggerPrint(dataUrl) {
    this.sfx.celebrateSave();
    this.dialog.close();
    this.printImg.onload = () => {
      setTimeout(() => window.print(), 60);
    };
    this.printImg.src = dataUrl;
  }
}

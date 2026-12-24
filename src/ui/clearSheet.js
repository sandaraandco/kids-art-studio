export function wireClearSheet({ btnClear, onConfirmClear }) {
  const dialog = document.getElementById('clearDialog');

  btnClear.addEventListener('click', () => {
    dialog.returnValue = '';
    dialog.showModal();
  });

  dialog.addEventListener('close', () => {
    const choice = dialog.returnValue;
    dialog.returnValue = '';
    if (choice === 'clear') {
      onConfirmClear();
    }
  });
}

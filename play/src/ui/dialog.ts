import { closeTipsNow } from './tips.js';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

export interface ContentModalOptions {
  title: string;
  subtitle?: string;
  content: HTMLElement;
  closeText?: string;
  className?: string;
  onBack?: () => void;
  backText?: string;
}

let activeCleanup: ((result: boolean) => void) | null = null;

function openDialog(options: ConfirmDialogOptions & { alertOnly?: boolean }): Promise<boolean> {
  activeCleanup?.(false);
  closeTipsNow();

  return new Promise<boolean>((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'game-dialog-backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'game-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', options.title);
    dialog.tabIndex = -1;

    const head = document.createElement('div');
    head.className = 'game-dialog-head';
    const badge = document.createElement('span');
    badge.className = `game-dialog-badge${options.danger ? ' is-danger' : ''}`;
    badge.textContent = options.danger ? '!' : 'i';
    const titleEl = document.createElement('h3');
    titleEl.className = 'game-dialog-title';
    titleEl.textContent = options.title;
    head.append(badge, titleEl);

    const message = document.createElement('p');
    message.className = 'game-dialog-message';
    message.textContent = options.message;

    const actions = document.createElement('div');
    actions.className = 'game-dialog-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'game-dialog-btn game-dialog-cancel';
    cancelBtn.textContent = options.cancelText ?? '取消';
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = `game-dialog-btn game-dialog-confirm${options.danger ? ' is-danger' : ''}`;
    confirmBtn.textContent = options.confirmText ?? '确定';

    if (options.alertOnly) actions.append(confirmBtn);
    else actions.append(cancelBtn, confirmBtn);
    dialog.append(head, message, actions);
    backdrop.append(dialog);

    let settled = false;
    const finish = (result: boolean): void => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (activeCleanup === cleanup) activeCleanup = null;
      resolve(result);
    };
    const cleanup = (result: boolean): void => finish(result);
    activeCleanup = cleanup;

    confirmBtn.onclick = () => finish(true);
    cancelBtn.onclick = () => finish(false);
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) finish(false);
    });

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        confirmBtn.click();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        if (options.alertOnly) confirmBtn.focus();
        else {
          const active = document.activeElement;
          if (active === cancelBtn) confirmBtn.focus();
          else cancelBtn.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.body.append(backdrop);
    (options.danger ? cancelBtn : confirmBtn).focus({ preventScroll: true });
  });
}

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return openDialog(options);
}

export function alertDialog(title: string, message: string, okText = '知道了'): Promise<void> {
  return openDialog({ title, message, confirmText: okText, alertOnly: true }).then(() => undefined);
}

export function showContentModal(options: ContentModalOptions): void {
  activeCleanup?.(false);
  closeTipsNow();

  const backdrop = document.createElement('div');
  backdrop.className = 'game-dialog-backdrop';

  const dialog = document.createElement('div');
  dialog.className = `game-dialog game-detail-modal${options.className ? ` ${options.className}` : ''}`;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', options.title);
  dialog.tabIndex = -1;

  const head = document.createElement('div');
  head.className = 'modal-head';
  const titleWrap = document.createElement('div');
  titleWrap.className = 'modal-head-titles';
  const titleEl = document.createElement('h3');
  titleEl.className = 'game-dialog-title';
  titleEl.textContent = options.title;
  titleWrap.append(titleEl);
  if (options.subtitle) {
    const subEl = document.createElement('p');
    subEl.className = 'modal-subtitle';
    subEl.textContent = options.subtitle;
    titleWrap.append(subEl);
  }
  const topCloseBtn = document.createElement('button');
  topCloseBtn.type = 'button';
  topCloseBtn.className = 'modal-head-close';
  topCloseBtn.setAttribute('aria-label', '关闭弹窗');
  topCloseBtn.textContent = '×';
  head.append(titleWrap, topCloseBtn);

  const body = document.createElement('div');
  body.className = 'modal-body';
  body.append(options.content);

  const actions = document.createElement('div');
  actions.className = 'game-dialog-actions modal-actions';
  let backBtn: HTMLButtonElement | null = null;
  if (options.onBack) {
    backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'game-dialog-btn modal-back-btn';
    backBtn.textContent = options.backText ?? '← 返回';
    actions.append(backBtn);
  }
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'game-dialog-btn modal-close-btn';
  closeBtn.textContent = options.closeText ?? '关闭';
  actions.append(closeBtn);

  dialog.append(head, body, actions);
  backdrop.append(dialog);

  let settled = false;
  const finish = (): void => {
    if (settled) return;
    settled = true;
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  };
  const cleanup = (): void => finish();
  activeCleanup = cleanup;

  if (backBtn && options.onBack) {
    const onBack = options.onBack;
    backBtn.onclick = () => {
      finish();
      onBack();
    };
  }
  topCloseBtn.onclick = finish;
  closeBtn.onclick = finish;
  backdrop.addEventListener('pointerdown', (event) => {
    if (event.target === backdrop) finish();
  });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish();
    }
  };
  document.addEventListener('keydown', onKeyDown, true);
  document.body.append(backdrop);
  topCloseBtn.focus({ preventScroll: true });
}

export function closeGameDialog(result = false): void {
  if (activeCleanup) activeCleanup(result);
}

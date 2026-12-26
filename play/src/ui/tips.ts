import { showContentModal } from './dialog.js';

export type TipContent = string | HTMLElement | (() => HTMLElement | string);

export interface TipOptions {
  placement?: 'top' | 'bottom';
  maxWidth?: number;
}

let popoverEl: HTMLDivElement | null = null;
let activeTarget: HTMLElement | null = null;
let pinned = false;
let openTimer: number | null = null;
let closeTimer: number | null = null;
let listenersBound = false;

function ensurePopover(): HTMLDivElement {
  if (popoverEl && popoverEl.isConnected) return popoverEl;
  popoverEl = document.createElement('div');
  popoverEl.className = 'tip-popover';
  popoverEl.setAttribute('role', 'tooltip');
  popoverEl.hidden = true;
  document.body.append(popoverEl);
  bindGlobalListeners();
  return popoverEl;
}

function clearOpenTimer(): void {
  if (openTimer !== null) {
    window.clearTimeout(openTimer);
    openTimer = null;
  }
}

function clearCloseTimer(): void {
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function bindGlobalListeners(): void {
  if (listenersBound) return;
  listenersBound = true;
  document.addEventListener('pointerdown', (event) => {
    if (!popoverEl || popoverEl.hidden) return;
    const node = event.target as Node | null;
    if (node && activeTarget?.contains(node)) return;
    closeTipsNow();
  }, true);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && popoverEl && !popoverEl.hidden) closeTipsNow();
  });
  window.addEventListener('resize', () => {
    if (popoverEl && !popoverEl.hidden && activeTarget?.isConnected) positionPopover(activeTarget);
  });
  window.addEventListener('scroll', () => {
    if (popoverEl && !popoverEl.hidden && !pinned) closeTipsNow();
  }, true);
}

export function closeTipsNow(): void {
  clearOpenTimer();
  clearCloseTimer();
  pinned = false;
  activeTarget = null;
  if (popoverEl) popoverEl.hidden = true;
}

function renderContent(target: HTMLElement): string | HTMLElement {
  if (!activeTarget) return '';
  const builder = (activeTarget as HTMLElement & { __tipContent?: TipContent }).__tipContent;
  const content = typeof builder === 'function' ? (builder as () => HTMLElement | string)() : builder ?? target.textContent ?? '';
  return content;
}

function positionPopover(target: HTMLElement): void {
  const pop = ensurePopover();
  const rect = target.getBoundingClientRect();
  const margin = 8;
  const gap = 8;
  const customMax = target.style.getPropertyValue('--tip-max-w').trim();
  pop.style.maxWidth = customMax || `${Math.min(380, window.innerWidth - margin * 2)}px`;
  pop.style.left = '0px';
  pop.style.top = '0px';
  pop.style.visibility = 'hidden';
  pop.hidden = false;
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  const prefer = (target as HTMLElement & { __tipPlacement?: string }).__tipPlacement;
  let top = prefer === 'top' ? rect.top - ph - gap : rect.bottom + gap;
  if (prefer !== 'top' && top + ph > window.innerHeight - margin && rect.top - ph - gap >= margin) {
    top = rect.top - ph - gap;
  } else if (prefer === 'top' && top < margin && rect.bottom + ph + gap <= window.innerHeight - margin) {
    top = rect.bottom + gap;
  }
  top = Math.max(margin, Math.min(top, window.innerHeight - ph - margin));
  let left = rect.left + rect.width / 2 - pw / 2;
  if (left + pw > window.innerWidth - margin) left = window.innerWidth - pw - margin;
  if (left < margin) left = margin;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  pop.style.visibility = 'visible';
}

function showFor(target: HTMLElement, pin: boolean): void {
  clearCloseTimer();
  clearOpenTimer();
  activeTarget = target;
  pinned = pin;
  const pop = ensurePopover();
  const content = renderContent(target);
  pop.replaceChildren();
  if (typeof content === 'string') {
    pop.textContent = content;
  } else {
    pop.append(content);
  }
  pop.hidden = false;
  positionPopover(target);
}

function scheduleClose(): void {
  clearCloseTimer();
  closeTimer = window.setTimeout(() => {
    if (!pinned) closeTipsNow();
  }, 160);
}

export function attachTip(target: HTMLElement, content: TipContent, options: TipOptions = {}): void {
  const el = target as HTMLElement & { __tipContent?: TipContent; __tipPlacement?: string };
  el.__tipContent = content;
  if (options.placement) el.__tipPlacement = options.placement;
  if (options.maxWidth) target.style.setProperty('--tip-max-w', `${options.maxWidth}px`);

  target.addEventListener('mouseenter', () => {
    clearCloseTimer();
    clearOpenTimer();
    const delay = popoverEl && !popoverEl.hidden && !pinned ? 30 : 130;
    openTimer = window.setTimeout(() => {
      if (activeTarget === target && pinned) return;
      showFor(target, false);
    }, delay);
  });
  target.addEventListener('mouseleave', () => {
    clearOpenTimer();
    scheduleClose();
  });
  target.addEventListener('focus', () => {
    if (!pinned) showFor(target, false);
  });
  target.addEventListener('blur', () => {
    if (!pinned) scheduleClose();
  });
  target.addEventListener('pointerdown', (event) => event.stopPropagation());
  target.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearOpenTimer();
    if (activeTarget === target && !popoverEl?.hidden && pinned) {
      closeTipsNow();
    } else {
      showFor(target, true);
    }
  });
}

export function helpDot(content: TipContent, label = '查看说明', _placement: 'top' | 'bottom' = 'bottom'): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tip-help-dot';
  btn.textContent = '?';
  btn.title = '';
  btn.setAttribute('aria-label', label);
  btn.addEventListener('pointerdown', (event) => event.stopPropagation());
  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const resolved = typeof content === 'function' ? content() : content;
    let body: HTMLElement;
    if (typeof resolved === 'string') {
      body = document.createElement('div');
      body.className = 'modal-section';
      const p = document.createElement('p');
      p.className = 'modal-desc';
      p.textContent = resolved;
      body.append(p);
    } else {
      body = resolved;
    }
    showContentModal({ title: label, content: body });
  });
  return btn;
}

export function tipChip(text: string, content: TipContent, className = '', ariaLabel?: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `tip-chip ${className}`.trim();
  btn.textContent = text;
  btn.setAttribute('aria-label', ariaLabel ?? text);
  attachTip(btn, content);
  return btn;
}

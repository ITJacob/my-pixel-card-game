export function isLandscapeOrientation(width: number, height: number): boolean {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 && width > height;
}

export async function lockPortraitOrientation(): Promise<boolean> {
  if (typeof screen === 'undefined') return false;
  const orientation = screen.orientation as (ScreenOrientation & { lock?: (mode: 'portrait') => Promise<void> }) | undefined;
  if (!orientation?.lock) return false;
  try {
    await orientation.lock('portrait');
    return true;
  } catch {
    return false;
  }
}

export async function requestPortraitLock(): Promise<boolean> {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {}
  return lockPortraitOrientation();
}

export function setupPortraitOrientation(onChange?: (blocked: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const overlay = document.createElement('div');
  overlay.className = 'portrait-orientation-blocker';
  overlay.hidden = true;
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '请使用竖屏');

  const card = document.createElement('div');
  card.className = 'orientation-lock-card';
  const icon = document.createElement('div');
  icon.className = 'orientation-phone-icon';
  icon.setAttribute('aria-hidden', 'true');
  const title = document.createElement('h2');
  title.textContent = '请使用竖屏游玩';
  const message = document.createElement('p');
  message.textContent = '游戏已固定竖屏布局，横屏模式下交互已暂停。请将手机旋转回竖屏。';
  const status = document.createElement('p');
  status.className = 'orientation-lock-status';
  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.className = 'orientation-lock-btn';
  lockBtn.textContent = '全屏并锁定竖屏';
  lockBtn.onclick = () => {
    void requestPortraitLock().then((locked) => {
      if (!locked) status.textContent = '当前浏览器不支持自动锁定，请手动旋转手机。';
      window.setTimeout(sync, 120);
    });
  };
  card.append(icon, title, message, lockBtn, status);
  overlay.append(card);
  document.body.append(overlay);

  const appRoot = document.getElementById('app');
  let lastBlocked: boolean | null = null;

  const sync = (): void => {
    const blocked = isLandscapeOrientation(window.innerWidth, window.innerHeight);
    overlay.hidden = !blocked;
    document.documentElement.classList.toggle('is-landscape-blocked', blocked);
    if (appRoot) {
      appRoot.inert = blocked;
      if (blocked) appRoot.setAttribute('aria-hidden', 'true');
      else appRoot.removeAttribute('aria-hidden');
    }
    if (blocked !== lastBlocked) {
      lastBlocked = blocked;
      onChange?.(blocked);
    }
  };

  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', sync);
  const media = window.matchMedia?.('(orientation: landscape)');
  media?.addEventListener?.('change', sync);
  sync();

  return () => {
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
    media?.removeEventListener?.('change', sync);
    overlay.remove();
    document.documentElement.classList.remove('is-landscape-blocked');
    if (appRoot) {
      appRoot.inert = false;
      appRoot.removeAttribute('aria-hidden');
    }
  };
}

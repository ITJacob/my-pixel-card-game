interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string; platform?: string }>;
}

export type AppInstallMode = 'prompt' | 'ios' | null;
export type AppInstallOutcome = 'accepted' | 'dismissed' | 'manual';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

const notifyListeners = (): void => {
  for (const listener of listeners) listener();
};

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches
    || nav.standalone === true;
}

export function isIosDevice(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function installMode(): AppInstallMode {
  if (isStandaloneApp()) return null;
  if (deferredPrompt) return 'prompt';
  if (isIosDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)) return 'ios';
  return null;
}

export function onInstallAvailabilityChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function requestAppInstall(): Promise<AppInstallOutcome> {
  if (deferredPrompt) {
    const promptEvent = deferredPrompt;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (deferredPrompt === promptEvent) deferredPrompt = null;
      notifyListeners();
      return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      return 'dismissed';
    }
  }
  return 'manual';
}

function preventContextMenu(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest?.('input, textarea, a')) return;
  event.preventDefault();
}

function preventGesture(event: Event): void {
  event.preventDefault();
}

function preventPinchTouchMove(event: TouchEvent): void {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}

export function setupPwa(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const html = document.documentElement;
  const syncStandalone = () => html.classList.toggle('is-standalone', isStandaloneApp());
  syncStandalone();
  window.matchMedia('(display-mode: standalone)').addEventListener?.('change', syncStandalone);

  document.addEventListener('contextmenu', preventContextMenu);
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('touchmove', preventPinchTouchMove, { passive: false });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyListeners();
  });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('./sw.js', document.baseURI), { scope: './' }).catch(() => {});
  });
}

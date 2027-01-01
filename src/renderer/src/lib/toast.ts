export type ToastTone = 'default' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = toasts.filter((item) => item.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

export function showToast(
  message: string,
  options: { tone?: ToastTone; duration?: number } = {},
): number {
  const id = nextId++;
  const tone = options.tone ?? 'default';
  toasts = [...toasts.slice(-2), { id, message, tone }];
  emit();
  const duration = options.duration ?? (tone === 'error' ? 4200 : 3000);
  timers.set(
    id,
    setTimeout(() => dismissToast(id), duration),
  );
  return id;
}

export const toast = {
  info: (message: string) => showToast(message),
  success: (message: string) => showToast(message, { tone: 'success' }),
  error: (message: string) => showToast(message, { tone: 'error' }),
};

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getToasts(): ToastItem[] {
  return toasts;
}

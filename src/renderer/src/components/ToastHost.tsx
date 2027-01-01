import { useSyncExternalStore } from 'react';
import { cx } from '@/lib/format';
import { dismissToast, getToasts, subscribeToasts } from '@/lib/toast';
import { Icon } from './Icon';

export function ToastHost() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getToasts);
  if (!toasts.length) return null;
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((item) => (
        <div key={item.id} className={cx('toast', `toast--${item.tone}`)} role="status">
          <span className="toast-icon" aria-hidden="true">
            <Icon
              name={item.tone === 'success' ? 'checkCircle' : item.tone === 'error' ? 'error' : 'info'}
              size={18}
            />
          </span>
          <span className="toast-message">{item.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="关闭提示"
            onClick={() => dismissToast(item.id)}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

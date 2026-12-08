import { useEffect } from 'react';
import { useApp } from '../state/store';
import { IconCheck, IconClose } from './Icons';

export default function Toasts() {
  const { state, dispatch } = useApp();

  // Safety net: ensure every toast auto-dismisses even if added directly via dispatch
  useEffect(() => {
    if (!state.toasts.length) return undefined;
    const timers = state.toasts.map((t) =>
      setTimeout(() => dispatch({ type: 'REMOVE_TOAST', id: t.id }), 2800)
    );
    return () => timers.forEach(clearTimeout);
  }, [state.toasts, dispatch]);

  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {state.toasts.map((t) => (
        <div className="toast" key={t.id}>
          <span className="toast-icon"><IconCheck /></span>
          <span className="toast-msg">{t.msg}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Dismiss notification"
            onClick={() => dispatch({ type: 'REMOVE_TOAST', id: t.id })}
          >
            <IconClose />
          </button>
        </div>
      ))}
    </div>
  );
}

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../state/store';
import { IconAlert, IconArrowRight, IconBell, IconCheck, IconClose } from './Icons';

const CATEGORY_LABELS = {
  certification: 'Dataset Certification',
  approval: 'Analysis Approval',
  system: 'Notification',
};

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

export function NotificationPopups({ goPage }) {
  const { state, dispatch, markNotificationsRead } = useApp();
  const isAdmin = state.role === 'admin';

  useEffect(() => {
    if (!state.notifPopups.length) return undefined;
    const timers = state.notifPopups.map((n) =>
      setTimeout(() => dispatch({ type: 'REMOVE_NOTIF_POPUP', id: n.id }), 5500)
    );
    return () => timers.forEach(clearTimeout);
  }, [state.notifPopups, dispatch]);

  if (!state.notifPopups.length) return null;

  return createPortal(
    <div className="notif-popup-wrap" role="status" aria-live="polite" aria-label="Incoming notifications">
      {state.notifPopups.map((n) => {
        const tone = n.tone || 'info';
        const Icon = tone === 'ok' ? IconCheck : (tone === 'danger' || tone === 'warn' ? IconAlert : IconBell);
        const categoryLabel = CATEGORY_LABELS[n.category] || CATEGORY_LABELS.system;
        const canOpenInPanel = isAdmin && Boolean(n.targetPage);

        return (
          <div
            key={n.popupKey || n.id}
            className={`notif-popup-card tone-${tone}${canOpenInPanel ? ' clickable' : ''}`}
            onClick={() => {
              if (canOpenInPanel && goPage) goPage(n.targetPage);
              markNotificationsRead(n.id);
              dispatch({ type: 'REMOVE_NOTIF_POPUP', id: n.id });
            }}
          >
            <div className="notif-popup-top">
              <div className="notif-popup-brand">
                <span className={`notif-popup-icon tone-${tone}`}>
                  <Icon />
                </span>
                <span className="notif-popup-cat">{categoryLabel}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="notif-popup-time">Just now</span>
                <button
                  type="button"
                  className="notif-popup-close"
                  aria-label="Dismiss notification popup"
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'REMOVE_NOTIF_POPUP', id: n.id });
                  }}
                >
                  <IconClose />
                </button>
              </div>
            </div>

            <div className="notif-popup-title">{n.title}</div>
            <div className="notif-popup-msg">{n.message}</div>

            {canOpenInPanel && (
              <div className="notif-popup-action">
                <span>Open in panel</span>
                <IconArrowRight />
              </div>
            )}

            <div className={`notif-popup-timer tone-${tone}`} />
          </div>
        );
      })}
    </div>,
    document.body
  );
}

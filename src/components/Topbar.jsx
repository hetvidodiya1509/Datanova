import { useState, useRef, useEffect } from 'react';
import { useApp } from '../state/store';
import { timeAgo } from '../lib/dataUtils';
import { IconSearch, IconBell, IconSun, IconMoon, IconCrown, IconZap, IconCheck, IconTrash, IconArrowRight, IconPanelLeft } from './Icons';

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  datasets: 'Datasets',
  analyses: 'Analysis',
  reports: 'Reports',
  visuals: 'Visual Reports',
  settings: 'Settings',
  templates: 'Templates',
  users: 'Users',
  teams: 'Teams',
  certification: 'Dataset Certification',
  requests: 'Analysis Approval',
  pricing: 'Plans & Subscription',
};

function getInitials(name) {
  if (!name) return 'DN';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Topbar({ page, goPage, sidebarOpen = true, onToggleSidebar }) {
  const { state, dispatch, hasData, currentUser, markNotificationsRead, clearNotifications } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  const u = currentUser();
  const profileName = state.authUser?.name || u?.name || 'User';
  const initials = getInitials(profileName);
  const notifications = state.notifications || [];
  const unreadCount = notifications.filter((n) => !n.read).length;
  const plan = state.plan || 'free';

  useEffect(() => {
    if (!notifOpen) return undefined;
    const onPointerDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen]);

  const toggleNotifications = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && unreadCount > 0) {
      markNotificationsRead();
    }
  };

  const onSearch = (e) => {
    const value = e.target.value;
    if (!hasData()) return;
    dispatch({ type: 'SET_PREVIEW', payload: { search: value, page: 1 } });
    if (page !== 'datasets') goPage('datasets', 'overview');
  };

  return (
    <header className="topbar">
      {!sidebarOpen && onToggleSidebar && (
        <button
          type="button"
          className="icon-btn sidebar-show-btn"
          title="Show sidebar"
          aria-label="Show sidebar"
          onClick={onToggleSidebar}
        >
          <IconPanelLeft />
        </button>
      )}
      <div className="page-title">
        {PAGE_TITLES[page] || page}
        <span className="engine-pill"><span className="dot" />Live engine</span>
      </div>

      <div className="search-wrap">
        <IconSearch />
        <input
          placeholder={hasData() ? 'Search rows, columns, teams…' : 'Load a dataset to search rows…'}
          value={state.preview.search}
          onChange={onSearch}
        />
      </div>

      <div className="topbar-actions">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginRight: 2 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-1)', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {profileName}
          </span>
          <span className={'pill ' + (state.role === 'admin' ? 'pill-gradient' : 'pill-emerald')}>
            {state.role === 'admin' ? 'Admin' : 'Analyst'}
          </span>
        </div>

        {state.role !== 'admin' && (
          <button
            type="button"
            className={'topbar-plan-pill plan-' + plan + (page === 'pricing' ? ' active' : '')}
            title="View subscription plans"
            onClick={() => goPage('pricing')}
          >
            {plan === 'free' ? <IconZap /> : <IconCrown />}
            <span>{plan.toUpperCase()}</span>
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          title={state.theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
          aria-label="Toggle theme"
          onClick={() => dispatch({ type: 'SET_THEME', theme: state.theme === 'dark' ? 'light' : 'dark' })}
        >
          {state.theme === 'dark' ? <IconSun /> : <IconMoon />}
        </button>

        <div className="notif-wrap" ref={notifRef}>
          <button
            type="button"
            className={'icon-btn' + (notifOpen ? ' active' : '')}
            title={unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? 's' : ''}` : 'Notifications'}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={toggleNotifications}
          >
            <IconBell />
            {unreadCount > 0 && <span className="dot-badge" aria-label="Unread notifications" />}
          </button>

          {notifOpen && (
            <div className="notif-dropdown" role="dialog" aria-label="Notifications">
              <div className="notif-head">
                <div className="notif-head-title">
                  <span>Notifications</span>
                  {notifications.length > 0 && (
                    <span className="notif-count-pill">{notifications.length}</span>
                  )}
                </div>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    className="notif-clear-btn"
                    onClick={clearNotifications}
                  >
                    <IconTrash /> Clear
                  </button>
                )}
              </div>

              <div className="notif-list">
                {notifications.length === 0 ? (
                  <div className="notif-empty">
                    <div className="notif-empty-icon"><IconCheck /></div>
                    <div className="notif-empty-title">You're all caught up</div>
                    <div className="notif-empty-sub">Updates about datasets, training, and your plan will appear here.</div>
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      type="button"
                      key={n.id}
                      className={'notif-item' + (n.targetPage ? ' clickable' : '') + (!n.read ? ' unread' : '')}
                      onClick={() => {
                        if (!n.read) markNotificationsRead(n.id);
                        if (n.targetPage) goPage(n.targetPage);
                        setNotifOpen(false);
                      }}
                    >
                      <div className={'notif-tone-dot tone-' + (n.tone || 'info')} />
                      <div className="notif-item-body">
                        <div className="notif-item-title">{n.title}</div>
                        <div className="notif-item-msg">{n.message}</div>
                        <div className="notif-item-time">{timeAgo(n.ts)}</div>
                      </div>
                      {n.targetPage && <IconArrowRight className="notif-arrow" />}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className={'topbar-avatar' + (page === 'settings' ? ' active' : '')}
          title={`${profileName} — Open Settings`}
          aria-label="Open account settings"
          onClick={() => goPage('settings')}
        >
          {initials}
        </button>
      </div>
    </header>
  );
}

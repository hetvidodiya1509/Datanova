import { useApp } from '../state/store';
import { NAV_ICONS, IconCrown, IconZap, IconLogOut, IconChevron, IconPanelLeft } from './Icons';

const NAV_DEFS = {
  user: [
    { page: 'dashboard', label: 'Dashboard' }, { page: 'datasets', label: 'Datasets' }, { page: 'templates', label: 'Templates' },
    { page: 'analyses', label: 'Analysis' }, { page: 'reports', label: 'Reports' }, { page: 'visuals', label: 'Visual Reports' },
    { page: 'settings', label: 'Settings' },
  ],
  admin: [
    { page: 'dashboard', label: 'Dashboard' }, { page: 'users', label: 'Users' }, { page: 'teams', label: 'Teams' },
    { page: 'certification', label: 'Dataset Certification' },
    { page: 'requests', label: 'Analysis Approval' }, { page: 'reports', label: 'Reports' }, { page: 'visuals', label: 'Visual Reports' },
    { page: 'settings', label: 'Settings' },
  ],
};

const PLAN_COPY = {
  free: {
    badge: 'Free Plan',
    title: "Let's upgrade!",
    desc: 'Unlock all 10 ML models & 500k rows.',
  },
  pro: {
    badge: 'Pro Plan',
    title: 'Pro Plan Active',
    desc: '10 ML models · 500k row capacity.',
  },
  enterprise: {
    badge: 'Enterprise',
    title: 'Enterprise Active',
    desc: 'Unlimited scale & team governance.',
  },
};

function getInitials(name) {
  if (!name) return 'DN';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Sidebar({ page, goPage, collapsed, onHide }) {
  const { state, dispatch, currentUser } = useApp();
  const list = NAV_DEFS[state.role] || NAV_DEFS.user;
  const u = currentUser();

  const profileName = state.authUser?.name || u?.name || 'User';
  const profileRole = state.role === 'admin'
    ? 'Organization Admin'
    : (state.accountType === 'solo' ? 'Analyst · Solo' : (u?.roleTitle ? `${u.roleTitle} · Team` : 'Analyst'));
  const initials = getInitials(profileName);

  const isAdmin = state.role === 'admin';
  const plan = state.plan || 'free';
  const planInfo = isAdmin
    ? (plan === 'enterprise'
        ? {
            badge: 'Enterprise',
            title: 'Enterprise Active',
            desc: 'Unlimited scale & team governance.',
          }
        : {
            badge: PLAN_COPY[plan]?.badge || 'Free Plan',
            title: "Let's upgrade to the Enterprise plan!",
            desc: 'Unlock unlimited scale & team governance.',
          })
    : (PLAN_COPY[plan] || PLAN_COPY.free);
  const workspaceLabel = state.role === 'admin'
    ? 'Admin Console'
    : (state.accountType === 'solo' ? 'Solo Workspace' : 'Team Workspace');

  return (
    <aside className={'sidebar' + (collapsed ? ' collapsed' : '')} aria-hidden={collapsed}>
      <div className="brand">
        <div className="brand-mark">
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="brand-name">Datanova</div>
          <div className="brand-sub">{workspaceLabel}</div>
        </div>
        {onHide && (
          <button
            type="button"
            className="sidebar-hide-btn"
            title="Hide sidebar"
            aria-label="Hide sidebar"
            onClick={onHide}
          >
            <IconPanelLeft />
          </button>
        )}
      </div>

      <div className="nav-section-label">Navigation</div>
      <nav className="nav-group">
        {list.map((item) => {
          const Icon = NAV_ICONS[item.page] || NAV_ICONS.reports;
          return (
            <button key={item.page} className={'nav-item' + (page === item.page ? ' active' : '')} onClick={() => goPage(item.page)}>
              <Icon />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <button
        type="button"
        className={'sidebar-cta' + (page === 'pricing' ? ' active' : '')}
        onClick={() => goPage('pricing')}
        title={isAdmin ? 'Upgrade to Enterprise plan' : 'View subscription plans'}
      >
        <div className="sidebar-cta-top">
          <span className="sidebar-plan-badge">
            {plan === 'free' ? <IconZap /> : <IconCrown />}
            {planInfo.badge}
          </span>
        </div>
        <h4>{planInfo.title}</h4>
        <p>{planInfo.desc}</p>
      </button>

      <div className="profile-block">
        <button
          type="button"
          className={'profile-trigger' + (page === 'settings' ? ' active' : '')}
          onClick={() => goPage('settings')}
          title="Open Account & Settings"
        >
          <div className="avatar">{initials}</div>
          <div className="profile-info">
            <div className="profile-name">{profileName}</div>
            <div className="profile-role">{profileRole}</div>
          </div>
          <IconChevron className="profile-chevron" />
        </button>
        <button
          type="button"
          className="logout-btn"
          title="Log out"
          aria-label="Log out"
          onClick={() => dispatch({ type: 'LOGOUT' })}
        >
          <IconLogOut />
        </button>
      </div>
    </aside>
  );
}

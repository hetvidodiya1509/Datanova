import { useApp } from '../state/store';
import { NAV_ICONS, IconSparkle } from './Icons';

const NAV_DEFS = {
  user: [
    { page: 'dashboard', label: 'Dashboard' }, { page: 'datasets', label: 'Datasets' }, { page: 'templates', label: 'Templates' },
    { page: 'analyses', label: 'Analysis' }, { page: 'reports', label: 'Reports' }, { page: 'visuals', label: 'Visual Reports' },
    { page: 'settings', label: 'Settings' },
  ],
  admin: [
    { page: 'dashboard', label: 'Dashboard' }, { page: 'users', label: 'Users' }, { page: 'teams', label: 'Teams' },
    { page: 'templates', label: 'Templates' }, { page: 'certification', label: 'Dataset Certification' },
    { page: 'requests', label: 'Analysis Requests' }, { page: 'reports', label: 'Reports' }, { page: 'visuals', label: 'Visual Reports' },
    { page: 'settings', label: 'Settings' },
  ],
};

export default function Sidebar({ page, goPage }) {
  const { state, dispatch, currentUser } = useApp();
  // state.role now comes from the real logged-in MongoDB user (set on LOGIN),
  // so nav items are always correct for whoever is actually signed in —
  // no more manually toggling between User/Admin views.
  const list = NAV_DEFS[state.role] || NAV_DEFS.user;
  const u = currentUser();

  const profileName = state.authUser?.name || (state.role === 'admin' ? 'Hetvi Thakkar' : (u ? u.name : 'Hetvi Thakkar'));
  const profileRole = state.role === 'admin' ? 'Organization Admin' : (u ? u.roleTitle : 'Analyst');
  const initials = profileName.split(' ').map((s) => s[0]).slice(0, 2).join('');

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
        </div>
        <div>
          <div className="brand-name">Datanova</div>
          <div className="brand-sub">Data Engine</div>
        </div>
      </div>

      <div className="role-pills" style={{ pointerEvents: 'none' }}>
        <span className={'role-pill' + (state.role === 'user' ? ' active' : '')}>User</span>
        <span className={'role-pill' + (state.role === 'admin' ? ' active' : '')}>Admin</span>
      </div>

      <nav className="nav-group">
        {list.map((item) => {
          // Fallback to the Reports icon if this nav key has no dedicated
          // icon yet (avoids a crash on newly added pages like 'visuals').
          const Icon = NAV_ICONS[item.page] || NAV_ICONS.reports;
          return (
            <button key={item.page} className={'nav-item' + (page === item.page ? ' active' : '')} onClick={() => goPage(item.page)}>
              <Icon />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div
        className="sidebar-cta"
        onClick={() => goPage('pricing')}
        style={{
          cursor: 'pointer',
          outline: page === 'pricing' ? '2px solid var(--teal)' : 'none',
          outlineOffset: 2,
        }}
      >
        <h4>Let's upgrade!</h4>
        <p style={{ marginBottom: 0 }}>View subscription plans.</p>
      </div>

      <div className="profile-block">
        <div className="avatar">{initials}</div>
        <div className="profile-info">
          <div className="profile-name">{profileName}</div>
          <div className="profile-role">{profileRole}</div>
        </div>
        <button className="logout-btn" title="Log out" onClick={() => dispatch({ type: 'LOGOUT' })}>
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></svg>
        </button>
      </div>
    </aside>
  );
}
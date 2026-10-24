import { useApp } from '../state/store';
import { IconSearch, IconBell } from './Icons';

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
  requests: 'Analysis Requests',
  pricing: 'Plans & Subscription',
};

export default function Topbar({ page, goPage }) {
  const { state, dispatch, hasData, currentUser } = useApp();
  const u = currentUser();
  const initials = (state.role === 'admin' ? 'HT' : (u ? u.name.split(' ').map((s) => s[0]).slice(0, 2).join('') : 'HT'));

  const onSearch = (e) => {
    const value = e.target.value;
    if (!hasData()) return;
    dispatch({ type: 'SET_PREVIEW', payload: { search: value, page: 1 } });
    if (!(page === 'datasets')) goPage('datasets', 'overview');
  };

  return (
    <div className="topbar">
      <div className="page-title">
        {PAGE_TITLES[page] || page}
        <span className="engine-pill"><span className="dot" />Live engine</span>
      </div>
      <div className="search-wrap">
        <IconSearch />
        <input placeholder="Search rows, columns, teams…" value={state.preview.search} onChange={onSearch} />
      </div>
      <div className="topbar-actions">
        <button className="icon-btn" title="Notifications" onClick={() => dispatch({ type: 'ADD_TOAST', id: Math.random().toString(36), msg: 'You are all caught up.' })}>
          <IconBell />
          <span className="dot-badge" />
        </button>
        <div className="topbar-avatar">{initials}</div>
      </div>
    </div>
  );
}

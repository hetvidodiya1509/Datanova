import { useState, useMemo, useEffect } from 'react';
import { AppProvider, useApp } from './state/store';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import Toasts from './components/Toasts';
import AmbientBackdrop from './components/AmbientBackdrop';
import Dashboard from './components/pages/Dashboard';
import Datasets from './components/pages/Datasets';
import Analyses from './components/pages/Analyses';
import Reports from './components/pages/Reports';
import Visuals from './components/pages/Visuals';
import Templates from './components/pages/Templates';
import Users from './components/pages/Users';
import Teams from './components/pages/Teams';
import Certification from './components/pages/Certification';
import Requests from './components/pages/Requests';
import Settings from './components/pages/Settings';
import Pricing from './components/pages/Pricing';
import Login from './components/Login';

const NAV_DEFS = {
  user: ['dashboard', 'datasets', 'templates', 'analyses', 'reports', 'visuals', 'settings'],
  admin: ['dashboard', 'users', 'teams', 'templates', 'certification', 'requests', 'reports', 'visuals', 'settings'],
};
const PAGE_DEFAULT_SUB = { datasets: 'upload', analyses: 'models' };

function Shell() {
  const { state } = useApp();
  const [page, setPage] = useState('dashboard');
  const [subs, setSubs] = useState({ datasets: 'upload', analyses: 'models' });
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const validPages = [...(NAV_DEFS[state.role] || NAV_DEFS.user), 'pricing'];
  const activePage = validPages.includes(page) ? page : 'dashboard';

  const goPage = (p, sub) => {
    setPage(p);
    if (PAGE_DEFAULT_SUB[p]) {
      setSubs((s) => ({ ...s, [p]: sub || s[p] || PAGE_DEFAULT_SUB[p] }));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const goSub = (p, sub) => {
    if (typeof sub === 'undefined') { sub = p; p = activePage; }
    setSubs((s) => ({ ...s, [p]: sub }));
  };

  const content = useMemo(() => {
    switch (activePage) {
      case 'dashboard': return <Dashboard goPage={goPage} />;
      case 'datasets': return <Datasets sub={subs.datasets} goSub={(s) => goSub('datasets', s)} />;
      case 'analyses': return <Analyses sub={subs.analyses} goSub={(s) => goSub('analyses', s)} />;
      case 'reports': return <Reports />;
      case 'visuals': return <Visuals />;
      case 'templates': return <Templates />;
      case 'users': return <Users />;
      case 'teams': return <Teams />;
      case 'certification': return <Certification />;
      case 'requests': return <Requests />;
      case 'settings': return <Settings goPage={goPage} />;
      case 'pricing': return <Pricing />;
      default: return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage, subs, state]);

  return (
    <div className={'app-shell' + (sidebarOpen ? '' : ' sidebar-hidden')}>
      <AmbientBackdrop variant="app" />
      <Sidebar page={activePage} goPage={goPage} collapsed={!sidebarOpen} onHide={() => setSidebarOpen(false)} />
      <div className="main">
        <Topbar page={activePage} goPage={goPage} sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((v) => !v)} />
        <div className="page-content">
          <div className="page">{content}</div>
        </div>
      </div>
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Gate />
    </AppProvider>
  );
}

function Gate() {
  const { state } = useApp();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  useEffect(() => {
    const palettes = [
      { teal: '#0F9C8F', cyan: '#22D3EE' },
      { teal: '#1B8A5A', cyan: '#8CD97A' },
      { teal: '#C05B37', cyan: '#F0A34E' },
      { teal: '#C13B4E', cyan: '#F0788E' },
    ];
    const p = palettes[state.accent] || palettes[0];
    const root = document.documentElement.style;
    root.setProperty('--teal', p.teal);
    root.setProperty('--cyan', p.cyan);
    root.setProperty('--gradient', `linear-gradient(120deg, ${p.teal} 0%, ${p.cyan} 100%)`);
    root.setProperty('--gradient-soft', `linear-gradient(120deg, ${p.teal}1F 0%, ${p.cyan}1F 100%)`);
  }, [state.accent]);

  if (!state.authed) return <Login />;
  return <Shell />;
}
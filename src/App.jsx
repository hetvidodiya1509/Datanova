import { useState, useMemo, useEffect } from 'react';
import { AppProvider, useApp } from './state/store';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import Toasts, { NotificationPopups } from './components/Toasts';
import AmbientBackdrop from './components/AmbientBackdrop';
import PointerEffects from './components/PointerEffects';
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
import Login, { ForcePasswordChange } from './components/Login';

const NAV_DEFS = {
  user: ['dashboard', 'datasets', 'templates', 'analyses', 'reports', 'visuals', 'settings'],
  admin: ['dashboard', 'users', 'teams', 'certification', 'requests', 'reports', 'visuals', 'settings'],
};
const PAGE_DEFAULT_SUB = { datasets: 'upload', analyses: 'models' };

function readRequestedPage() {
  const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
  const path = (window.location.pathname || '').replace(/^\/+/, '').trim();
  const raw = hash || path;
  if (!raw) return null;
  const first = raw.split('/')[0].toLowerCase();
  return first || null;
}

function Shell() {
  const { state } = useApp();
  const validPages = useMemo(
    () => [...(state.role === 'admin' ? NAV_DEFS.admin : NAV_DEFS.user), 'pricing'],
    [state.role]
  );

  const [page, setPage] = useState(() => {
    const req = readRequestedPage();
    return req && validPages.includes(req) ? req : 'dashboard';
  });
  const [subs, setSubs] = useState({ datasets: 'upload', analyses: 'models' });
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const activePage = validPages.includes(page) ? page : 'dashboard';

  useEffect(() => {
    const enforceRoute = () => {
      const req = readRequestedPage();
      if (req && !validPages.includes(req)) {
        setPage('dashboard');
        if (window.location.hash) {
          window.history.replaceState(null, '', '#dashboard');
        }
      } else if (req && validPages.includes(req)) {
        setPage(req);
      }
    };
    enforceRoute();
    window.addEventListener('hashchange', enforceRoute);
    window.addEventListener('popstate', enforceRoute);
    return () => {
      window.removeEventListener('hashchange', enforceRoute);
      window.removeEventListener('popstate', enforceRoute);
    };
  }, [validPages]);

  const goPage = (p, sub) => {
    const next = validPages.includes(p) ? p : 'dashboard';
    setPage(next);
    if (window.location.hash !== `#${next}`) {
      window.history.replaceState(null, '', `#${next}`);
    }
    if (PAGE_DEFAULT_SUB[next]) {
      setSubs((s) => ({ ...s, [next]: sub || s[next] || PAGE_DEFAULT_SUB[next] }));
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
      <NotificationPopups goPage={goPage} />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <PointerEffects />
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
      { teal: '#0F9C8F', cyan: '#22D3C4' },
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
  if (state.authUser?.mustChangePassword) return <ForcePasswordChange />;
  return <Shell />;
}
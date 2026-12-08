import { useState } from 'react';
import { useApp } from '../state/store';
import { authApi, setToken } from '../lib/api';
import AmbientBackdrop from './AmbientBackdrop';
import { IconSparkle, IconCheck, IconUsers, IconTeams, IconShield, IconSun, IconMoon, IconArrowRight } from './Icons';

const ROLE_SHOWCASE = {
  user: {
    badge: 'Analyst ML Studio',
    title: 'Turn raw CSVs into trained models — right in your browser.',
    stats: [
      { value: '10', label: 'ML Algorithms' },
      { value: '7-Step', label: 'Guided Clean' },
      { value: 'PDF', label: 'Live Reports' },
    ],
    features: [
      'Upload a CSV and inspect live column distributions instantly',
      'Guided cleaning pipeline — missing values, duplicates, encoding',
      'Train Logistic Regression, Random Forest, SVM & Neural Nets',
      'Feature importance explainability and AI-written insights',
    ],
    formTitleSignin: 'Welcome back, Analyst',
    formTitleSignup: 'Create your Analyst account',
    formSubSignin: 'Sign in to access your datasets & ML workspace',
    formSubSignup: 'Start cleaning data and training models in minutes',
    demoLabel: 'Continue with Analyst demo',
  },
  admin: {
    badge: 'Admin Control Center',
    title: 'Govern teams, certify datasets, and oversee org-wide workflows.',
    stats: [
      { value: 'RBAC', label: 'Team Roles' },
      { value: 'Live', label: 'Cert Queue' },
      { value: 'Full', label: 'Audit Trail' },
    ],
    features: [
      'Manage organization users, teams, and role assignments',
      'Review and certify analyst datasets before model training',
      'Prioritize and approve team analysis requests in real time',
      'Publish organization-wide templates and monitor activity',
    ],
    formTitleSignin: 'Admin Control Sign In',
    formTitleSignup: 'Create an Admin account',
    formSubSignin: 'Sign in to manage teams, certifications & requests',
    formSubSignup: 'Set up an organization administrator workspace',
    demoLabel: 'Continue with Admin demo',
  },
};

export default function Login() {
  const { state, dispatch, toast } = useApp();
  const [mode, setMode] = useState('signin'); // signin | signup
  const [role, setRole] = useState('user');
  const [accountType, setAccountType] = useState('solo'); // solo | team — only matters when role === 'user'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const effectiveAccountType = role === 'admin' ? 'team' : accountType;
  const showcase = ROLE_SHOWCASE[role] || ROLE_SHOWCASE.user;

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && !name.trim()) { setError('Please enter your full name.'); return; }
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email)) { setError('Please enter a valid email address.'); return; }
    if (!password || password.length < 4) { setError('Password must be at least 4 characters.'); return; }

    setLoading(true);
    try {
      const payload = mode === 'signup'
        ? await authApi.signup({ name: name.trim(), email: email.trim(), password, role, accountType: effectiveAccountType })
        : await authApi.login({ email: email.trim(), password });

      const { token, user } = payload;
      setToken(token);
      dispatch({ type: 'LOGIN', role: user.role, accountType: user.accountType, user });
      toast(`Welcome${mode === 'signup' ? '' : ' back'}, ${user.name.split(' ')[0]}!`);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const quickDemo = async (asRole) => {
    setLoading(true);
    setError(null);
    try {
      const { token, user } = await authApi.demo({ role: asRole });
      setToken(token);
      dispatch({ type: 'LOGIN', role: user.role, accountType: user.accountType, user });
      toast(`Signed in with ${asRole === 'admin' ? 'Admin' : 'Analyst'} demo account.`);
    } catch (err) {
      setError(err.message || 'Could not start the demo account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={'login-shell' + (role === 'admin' ? ' role-admin' : ' role-user')}>
      <AmbientBackdrop variant="login" />

      <div className={'login-visual' + (role === 'admin' ? ' is-admin' : '')}>
        <span className="blob blob-a" /><span className="blob blob-b" />
        <div className="login-visual-grid" aria-hidden="true" />

        <div className="login-visual-inner">
          <div className="brand" style={{ marginBottom: 22, padding: 0 }}>
            <div className="brand-mark">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
            </div>
            <div>
              <div className="brand-name" style={{ color: '#fff', fontSize: 19 }}>Datanova</div>
              <div className="brand-sub" style={{ color: 'rgba(255,255,255,0.65)' }}>Data Engine</div>
            </div>
          </div>

          <div key={role} className="login-role-showcase">
            <div className="login-showcase-badge">
              {role === 'admin' ? <IconShield /> : <IconSparkle />}
              <span>{showcase.badge}</span>
            </div>

            <div className="login-visual-title">{showcase.title}</div>

            <div className="login-stat-strip">
              {showcase.stats.map((s) => (
                <div className="login-stat-box" key={s.label}>
                  <div className="login-stat-val">{s.value}</div>
                  <div className="login-stat-lbl">{s.label}</div>
                </div>
              ))}
            </div>

            <ul className="login-feature-list">
              {showcase.features.map((f, i) => (
                <li key={f} style={{ animationDelay: (i * 80) + 'ms' }}>
                  <IconCheck />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="login-form-side">
        <button
          type="button"
          className="icon-btn login-theme-btn"
          title={state.theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
          aria-label="Toggle theme"
          onClick={() => dispatch({ type: 'SET_THEME', theme: state.theme === 'dark' ? 'light' : 'dark' })}
        >
          {state.theme === 'dark' ? <IconSun /> : <IconMoon />}
        </button>

        <div className="login-card-surface">
          <div className="login-card">
            <div className="login-card-head">
              <div className="login-role-chip">
                {role === 'admin' ? <IconShield /> : <IconUsers />}
                <span>{role === 'admin' ? 'Administrator Portal' : 'Analyst Portal'}</span>
              </div>
              <div className="section-title" style={{ fontSize: 20, marginTop: 6 }}>
                {mode === 'signin' ? showcase.formTitleSignin : showcase.formTitleSignup}
              </div>
              <div className="section-sub">
                {mode === 'signin' ? showcase.formSubSignin : showcase.formSubSignup}
              </div>
            </div>

            {/* Animated Sliding Segmented Role Switch */}
            <div className="login-role-switch" role="tablist" aria-label="Select role">
              <div
                className="login-role-slider"
                style={{ transform: role === 'admin' ? 'translateX(100%)' : 'translateX(0%)' }}
              />
              <button
                type="button"
                role="tab"
                aria-selected={role === 'user'}
                className={'login-role-opt' + (role === 'user' ? ' active' : '')}
                onClick={() => setRole('user')}
              >
                <IconUsers />
                <div>
                  <div className="lro-title">Analyst</div>
                  <div className="lro-sub">ML &amp; Data</div>
                </div>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'admin'}
                className={'login-role-opt' + (role === 'admin' ? ' active' : '')}
                onClick={() => setRole('admin')}
              >
                <IconShield />
                <div>
                  <div className="lro-title">Admin</div>
                  <div className="lro-sub">Governance</div>
                </div>
              </button>
            </div>

            {role === 'user' && (
              <div className="field login-account-type-wrap">
                <label>How are you working?</label>
                <div className="account-type-row">
                  <button type="button" className={'account-type-card' + (accountType === 'solo' ? ' active' : '')} onClick={() => setAccountType('solo')}>
                    <IconUsers />
                    <div>
                      <div className="atc-title">Solo</div>
                      <div className="atc-sub">Just me — no approval steps, train instantly</div>
                    </div>
                  </button>
                  <button type="button" className={'account-type-card' + (accountType === 'team' ? ' active' : '')} onClick={() => setAccountType('team')}>
                    <IconTeams />
                    <div>
                      <div className="atc-title">Team</div>
                      <div className="atc-sub">Datasets go through admin certification</div>
                    </div>
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={submit}>
              {mode === 'signup' && (
                <div className="field">
                  <label>Full name</label>
                  <input className="select-box" placeholder="Hetvi Dodiya" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              )}
              <div className="field">
                <label>Email</label>
                <input className="select-box" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label>Password</label>
                <input className="select-box" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>

              {error && <div className="target-warn" style={{ marginBottom: 12 }}>{error}</div>}

              <button className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 4 }} disabled={loading}>
                <span>{loading ? 'Signing in…' : (mode === 'signin' ? 'Sign In' : 'Create Account')}</span>
                {!loading && <IconArrowRight />}
              </button>
            </form>

            <div className="dz-divider">or</div>
            <button className="btn btn-secondary" style={{ width: '100%' }} onClick={() => quickDemo(role)} disabled={loading}>
              <IconSparkle style={{ width: 15, height: 15, stroke: 'var(--teal)' }} />
              {showcase.demoLabel}
            </button>

            <div className="login-switch">
              {mode === 'signin' ? (
                <>Don't have an account? <button type="button" onClick={() => setMode('signup')}>Sign up</button></>
              ) : (
                <>Already have an account? <button type="button" onClick={() => setMode('signin')}>Sign in</button></>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

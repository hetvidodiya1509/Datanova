import { useState } from 'react';
import { useApp } from '../state/store';
import { IconSparkle, IconCheck, IconUsers, IconTeams } from './Icons';

const FEATURES = [
  'Upload a CSV and get live stats instantly',
  'Guided cleaning pipeline — missing values, duplicates, encoding',
  'Train Logistic Regression, Decision Tree & Random Forest in-browser',
  'Explainability and AI-written insights for every model',
];

export default function Login() {
  const { dispatch, toast } = useApp();
  const [mode, setMode] = useState('signin'); // signin | signup
  const [role, setRole] = useState('user');
  const [accountType, setAccountType] = useState('solo'); // solo | team — only matters when role === 'user'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const effectiveAccountType = role === 'admin' ? 'team' : accountType;

  const submit = (e) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && !name.trim()) { setError('Please enter your full name.'); return; }
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email)) { setError('Please enter a valid email address.'); return; }
    if (!password || password.length < 4) { setError('Password must be at least 4 characters.'); return; }

    setLoading(true);
    setTimeout(() => {
      const displayName = mode === 'signup' ? name.trim() : (name.trim() || email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
      dispatch({ type: 'LOGIN', role, accountType: effectiveAccountType, user: { name: displayName, email: email.trim() } });
      toast(`Welcome${mode === 'signup' ? '' : ' back'}, ${displayName.split(' ')[0]}!`);
      setLoading(false);
    }, 550);
  };

  const quickDemo = (asRole) => {
    setLoading(true);
    setTimeout(() => {
      dispatch({ type: 'LOGIN', role: asRole, accountType: asRole === 'admin' ? 'team' : accountType, user: { name: 'Hetvi Thakkar', email: 'hetvi.t@datanova.demo' } });
      toast('Signed in with demo account.');
      setLoading(false);
    }, 350);
  };

  return (
    <div className="login-shell">
      <div className="login-visual">
        <span className="blob blob-a" /><span className="blob blob-b" />
        <div className="login-visual-inner">
          <div className="brand" style={{ marginBottom: 40 }}>
            <div className="brand-mark">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
            </div>
            <div>
              <div className="brand-name" style={{ color: '#fff' }}>Datanova</div>
              <div className="brand-sub" style={{ color: 'rgba(255,255,255,0.6)' }}>Data Engine</div>
            </div>
          </div>
          <div className="login-visual-title">Turn raw CSVs into trained models — right in your browser.</div>
          <ul className="login-feature-list">
            {FEATURES.map((f, i) => (
              <li key={f} style={{ animationDelay: (i * 90) + 'ms' }}><IconCheck />{f}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="login-form-side">
        <div className="login-card">
          <div className="login-card-head">
            <div className="section-title" style={{ fontSize: 20 }}>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</div>
            <div className="section-sub">{mode === 'signin' ? 'Sign in to continue to Datanova' : 'Start analyzing your data in minutes'}</div>
          </div>

          <div className="role-pills" style={{ margin: '4px 0 14px' }}>
            <button type="button" className={'role-pill' + (role === 'user' ? ' active' : '')} onClick={() => setRole('user')}>Analyst</button>
            <button type="button" className={'role-pill' + (role === 'admin' ? ' active' : '')} onClick={() => setRole('admin')}>Admin</button>
          </div>

          {role === 'user' && (
            <div className="field" style={{ marginBottom: 18 }}>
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
              {loading ? 'Signing in…' : (mode === 'signin' ? 'Sign In' : 'Create Account')}
            </button>
          </form>

          <div className="dz-divider">or</div>
          <button className="btn btn-secondary" style={{ width: '100%' }} onClick={() => quickDemo(role)} disabled={loading}>
            <IconSparkle style={{ width: 15, height: 15 }} />Continue with demo account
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
  );
}

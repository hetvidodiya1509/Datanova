import { useState } from 'react';
import { useApp } from '../../state/store';
import { IconSun, IconMoon } from '../Icons';

const ACCENTS = [
  { name: 'Teal', bg: 'linear-gradient(135deg,#0F9C8F,#22D3EE)' },
  { name: 'Emerald', bg: 'linear-gradient(135deg,#1B8A5A,#8CD97A)' },
  { name: 'Amber', bg: 'linear-gradient(135deg,#C05B37,#F0A34E)' },
  { name: 'Rose', bg: 'linear-gradient(135deg,#C13B4E,#F0788E)' },
];

export default function Settings() {
  const { state, dispatch, currentUser, isSolo } = useApp();
  const [autoExport, setAutoExport] = useState(false);
  const [includeMeta, setIncludeMeta] = useState(true);
  const u = currentUser();

  return (
    <div className="card" style={{ padding: 24, maxWidth: 680 }}>
      <div className="settings-row">
        <div><div className="settings-label">Theme</div><div className="settings-sub">Choose how Datanova looks on your device</div></div>
        <div className="theme-pills">
          <button className={'theme-pill' + (state.theme === 'light' ? ' active' : '')} onClick={() => dispatch({ type: 'SET_THEME', theme: 'light' })}><IconSun />Light</button>
          <button className={'theme-pill' + (state.theme === 'dark' ? ' active' : '')} onClick={() => dispatch({ type: 'SET_THEME', theme: 'dark' })}><IconMoon />Dark</button>
        </div>
      </div>
      <div className="settings-row">
        <div><div className="settings-label">Accent Color</div><div className="settings-sub">Applied live to primary buttons and highlights</div></div>
        <div className="swatch-row">
          {ACCENTS.map((a, i) => (
            <div key={a.name} title={a.name} className={'swatch' + (state.accent === i ? ' active' : '')} style={{ background: a.bg }} onClick={() => dispatch({ type: 'SET_ACCENT', accent: i })} />
          ))}
        </div>
      </div>
      <div className="settings-row">
        <div><div className="settings-label">Account Type</div><div className="settings-sub">{isSolo() ? 'Solo — datasets skip admin approval' : 'Team — datasets go through certification'}</div></div>
        <span className={'pill ' + (isSolo() ? 'pill-emerald' : 'pill-neutral')}>{isSolo() ? 'Solo' : 'Team'}</span>
      </div>
      <div className="settings-row">
        <div>
          <div className="settings-label">Subscription Plan</div>
          <div className="settings-sub">
            {state.plan === 'enterprise'
              ? 'Enterprise tier — unlimited limits & team workflows'
              : state.plan === 'pro'
              ? 'Pro tier — 500k rows & all 10 ML models unlocked'
              : 'Free tier — 10k rows & 5 standard ML models'}
          </div>
        </div>
        <span className={'pill ' + (state.plan === 'enterprise' ? 'pill-emerald' : state.plan === 'pro' ? 'pill-gradient' : 'pill-neutral')} style={{ textTransform: 'uppercase' }}>
          {state.plan || 'free'}
        </span>
      </div>
      <div className="settings-row">
        <div><div className="settings-label">Language</div><div className="settings-sub">Interface display language</div></div>
        <div className="select-box" style={{ width: 'auto' }}>English (US)</div>
      </div>
      <div className="settings-row">
        <div><div className="settings-label">Auto-export reports</div><div className="settings-sub">Generate a report automatically after training completes</div></div>
        <button className={'switch' + (autoExport ? ' on' : '')} onClick={() => setAutoExport((v) => !v)} />
      </div>
      <div className="settings-row">
        <div><div className="settings-label">Include metadata in exports</div><div className="settings-sub">Adds column types &amp; cleaning steps to downloads</div></div>
        <button className={'switch' + (includeMeta ? ' on' : '')} onClick={() => setIncludeMeta((v) => !v)} />
      </div>
      <div className="settings-row" style={{ borderBottom: 'none' }}>
        <div className="account-block">
          <div className="account-avatar">{(state.authUser?.name || u?.name || 'Hetvi Dodiya').split(' ').map((s) => s[0]).slice(0, 2).join('')}</div>
          <div><div className="settings-label">{state.authUser?.name || u?.name || 'Hetvi Dodiya'}</div><div className="settings-sub">{state.authUser?.email || u?.email || ''}</div></div>
        </div>
        <button className="btn btn-secondary" onClick={() => dispatch({ type: 'LOGOUT' })}>Log Out</button>
      </div>
    </div>
  );
}

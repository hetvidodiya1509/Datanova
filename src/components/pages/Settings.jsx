import { useState } from 'react';
import { useApp } from '../../state/store';
import { usersApi } from '../../lib/api';
import { IconSun, IconMoon, IconCrown, IconZap, IconArrowRight, IconLogOut, IconCheck, IconShield, IconLock } from '../Icons';

const ACCENTS = [
  { name: 'Teal', bg: 'linear-gradient(135deg,#0F9C8F,#22D3EE)' },
  { name: 'Emerald', bg: 'linear-gradient(135deg,#1B8A5A,#8CD97A)' },
  { name: 'Amber', bg: 'linear-gradient(135deg,#C05B37,#F0A34E)' },
  { name: 'Rose', bg: 'linear-gradient(135deg,#C13B4E,#F0788E)' },
];

const PLAN_DETAILS = {
  free: {
    label: 'Free',
    desc: '10,000 rows per dataset · 5 of 10 ML models',
    action: 'Upgrade Plan',
    pillClass: 'pill-neutral',
  },
  pro: {
    label: 'Pro',
    desc: '500,000 rows per dataset · All 10 ML models unlocked',
    action: 'Manage Plan',
    pillClass: 'pill-gradient',
  },
  enterprise: {
    label: 'Enterprise',
    desc: 'Unlimited rows · All 10 ML models & team governance',
    action: 'View Plan',
    pillClass: 'pill-emerald',
  },
};

function getInitials(name) {
  if (!name) return 'DN';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Settings({ goPage }) {
  const { state, dispatch, toast, currentUser, currentTeam, isSolo } = useApp();
  const u = currentUser();
  const myTeam = currentTeam();
  const profileName = state.authUser?.name || u?.name || 'User';
  const profileEmail = state.authUser?.email || u?.email || 'analyst@datanova.demo';
  const initials = getInitials(profileName);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState(null);
  const [pwSaving, setPwSaving] = useState(false);

  const effectivePlan = state.plan || 'free';
  const planMeta = PLAN_DETAILS[effectivePlan] || PLAN_DETAILS.free;
  const prefs = state.preferences || { autoExport: false, includeMeta: true };

  const submitPassword = async (e) => {
    e.preventDefault();
    setPwError(null);
    if (!currentPassword) { setPwError('Enter your current password.'); return; }
    if (!newPassword || newPassword.length < 6) { setPwError('New password must be at least 6 characters.'); return; }
    if (newPassword !== confirmPassword) { setPwError('New passwords do not match.'); return; }
    setPwSaving(true);
    try {
      const res = await usersApi.changeMyPassword({ currentPassword, newPassword });
      dispatch({ type: 'UPDATE_AUTH_USER', user: res.user });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast('Password updated successfully.');
    } catch (err) {
      setPwError(err.message || 'Could not update password.');
    } finally {
      setPwSaving(false);
    }
  };

  const togglePref = (key, label) => {
    const next = !prefs[key];
    dispatch({ type: 'SET_PREFERENCE', key, value: next });
    toast(`${label} ${next ? 'enabled' : 'disabled'}.`);
  };

  return (
    <div className="settings-shell">
      {/* Account Profile Header */}
      <div className="card settings-profile-hero">
        <div className="settings-profile-left">
          <div className="account-avatar-lg">{initials}</div>
          <div>
            <div className="settings-profile-name">{profileName}</div>
            <div className="settings-profile-email">{profileEmail}</div>
            <div className="settings-profile-badges">
              <span className={'pill ' + (state.role === 'admin' ? 'pill-gradient' : (isSolo() ? 'pill-emerald' : 'pill-neutral'))}>
                {state.role === 'admin' ? 'Organization Admin' : (isSolo() ? 'Solo Analyst' : 'Team Analyst')}
              </span>
              {myTeam && state.role !== 'admin' && (
                <span className="pill pill-neutral">{myTeam.name}</span>
              )}
              {state.role !== 'admin' && (
                <span className={'pill ' + planMeta.pillClass} style={{ textTransform: 'uppercase' }}>
                  {effectivePlan === 'free' ? <IconZap style={{ width: 12, height: 12 }} /> : <IconCrown style={{ width: 12, height: 12 }} />}
                  {planMeta.label} Plan
                </span>
              )}
            </div>
          </div>
        </div>
        <button className="btn btn-secondary" onClick={() => dispatch({ type: 'LOGOUT' })}>
          <IconLogOut stroke="currentColor" />
          Log Out
        </button>
      </div>

      <div className="grid grid-2 settings-grid">
        {/* Left column: Appearance & Export Preferences */}
        <div className="card settings-panel">
          <div className="settings-panel-head">
            <div className="section-title">Appearance &amp; Preferences</div>
            <div className="section-sub">Customize your workspace look and report exports</div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Theme</div>
              <div className="settings-sub">Switch between light and dark interface</div>
            </div>
            <div className="theme-pills">
              <button
                type="button"
                className={'theme-pill' + (state.theme === 'light' ? ' active' : '')}
                onClick={() => dispatch({ type: 'SET_THEME', theme: 'light' })}
              >
                <IconSun />Light
              </button>
              <button
                type="button"
                className={'theme-pill' + (state.theme === 'dark' ? ' active' : '')}
                onClick={() => dispatch({ type: 'SET_THEME', theme: 'dark' })}
              >
                <IconMoon />Dark
              </button>
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Accent Color</div>
              <div className="settings-sub">Active: {ACCENTS[state.accent]?.name || 'Teal'}</div>
            </div>
            <div className="swatch-row">
              {ACCENTS.map((a, i) => (
                <button
                  type="button"
                  key={a.name}
                  title={a.name}
                  aria-label={`${a.name} accent`}
                  className={'swatch' + (state.accent === i ? ' active' : '')}
                  style={{ background: a.bg }}
                  onClick={() => {
                    dispatch({ type: 'SET_ACCENT', accent: i });
                    toast(`Accent changed to ${a.name}.`);
                  }}
                >
                  {state.accent === i && <IconCheck style={{ width: 12, height: 12, stroke: '#fff' }} />}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Language</div>
              <div className="settings-sub">Interface display language</div>
            </div>
            <div className="select-box" style={{ width: 'auto' }}>English (US)</div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Auto-export reports</div>
              <div className="settings-sub">Generate a summary automatically after training completes</div>
            </div>
            <button
              type="button"
              aria-label="Toggle auto-export reports"
              className={'switch' + (prefs.autoExport ? ' on' : '')}
              onClick={() => togglePref('autoExport', 'Auto-export reports')}
            />
          </div>

          <div className="settings-row" style={{ borderBottom: 'none', paddingBottom: 4 }}>
            <div>
              <div className="settings-label">Include metadata in exports</div>
              <div className="settings-sub">Adds column types &amp; cleaning steps to downloads</div>
            </div>
            <button
              type="button"
              aria-label="Toggle metadata in exports"
              className={'switch' + (prefs.includeMeta ? ' on' : '')}
              onClick={() => togglePref('includeMeta', 'Metadata in exports')}
            />
          </div>
        </div>

        {/* Right column: Workspace, Subscription (analysts only) & Account Security */}
        <div className="card settings-panel">
          <div className="settings-panel-head">
            <div className="section-title">
              {state.role === 'admin' ? 'Account & Governance' : 'Subscription & Workspace'}
            </div>
            <div className="section-sub">
              {state.role === 'admin'
                ? 'Manage your administrator credentials and governance posture'
                : 'Manage your active plan limits and account security'}
            </div>
          </div>

          {state.role !== 'admin' && (
            <div
              role="button"
              tabIndex={0}
              className="settings-plan-card"
              onClick={() => goPage?.('pricing')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goPage?.('pricing'); } }}
            >
              <div className="settings-plan-top">
                <div>
                  <div className="settings-plan-eyebrow">Subscription Plan</div>
                  <div className="settings-plan-name">
                    {planMeta.label} Tier
                    <span className={'pill ' + planMeta.pillClass} style={{ textTransform: 'uppercase' }}>
                      {effectivePlan}
                    </span>
                  </div>
                </div>
                <div className="settings-plan-icon">
                  {effectivePlan === 'free' ? <IconZap /> : <IconCrown />}
                </div>
              </div>
              <p className="settings-plan-desc">{planMeta.desc}</p>
              {state.planExpiresAt && (
                <div className="settings-plan-expiry">
                  Active through {new Date(state.planExpiresAt).toLocaleDateString()}
                </div>
              )}
              <div className="settings-plan-footer">
                <span>{planMeta.action}</span>
                <IconArrowRight />
              </div>
            </div>
          )}

          <div className="settings-row">
            <div>
              <div className="settings-label">Role &amp; Workspace</div>
              <div className="settings-sub">
                {state.role === 'admin'
                  ? 'Administrator — oversees users, teams, certifications & requests'
                  : isSolo()
                    ? 'Solo — datasets skip admin approval and train immediately'
                    : (myTeam ? `Team (${myTeam.name}) — datasets go through admin certification` : 'Team — awaiting team assignment by administrator')}
              </div>
            </div>
            <span className={'pill ' + (state.role === 'admin' ? 'pill-gradient' : (isSolo() ? 'pill-emerald' : 'pill-neutral'))}>
              {state.role === 'admin' ? 'Admin' : (isSolo() ? 'Solo' : 'Team')}
            </span>
          </div>

          <form onSubmit={submitPassword} style={{ padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <IconLock style={{ width: 15, height: 15, stroke: 'var(--teal)' }} />
              <div className="settings-label">Change Password</div>
            </div>
            <div className="field">
              <label>Current Password</label>
              <input
                className="select-box"
                type="password"
                placeholder="Enter current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>
            <div className="checkout-field-row">
              <div className="field">
                <label>New Password</label>
                <input
                  className="select-box"
                  type="password"
                  placeholder="Min 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Confirm Password</label>
                <input
                  className="select-box"
                  type="password"
                  placeholder="Repeat new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>
            {pwError && <div className="target-warn" style={{ marginBottom: 10 }}>{pwError}</div>}
            <button type="submit" className="btn btn-primary btn-sm" disabled={pwSaving}>
              {pwSaving ? 'Saving…' : 'Update Password'}
            </button>
          </form>

          <div className="settings-row" style={{ borderBottom: 'none', paddingBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="stat-icon" style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--gradient-soft)' }}>
                <IconShield stroke="var(--teal)" />
              </div>
              <div>
                <div className="settings-label">In-Browser Data Privacy</div>
                <div className="settings-sub">Raw CSV training stays local on your device</div>
              </div>
            </div>
            <span className="pill pill-emerald">Protected</span>
          </div>
        </div>
      </div>
    </div>
  );
}

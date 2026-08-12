import { useApp } from '../../state/store';
import { currentStats, timeAgo } from '../../lib/dataUtils';
import { IconDatabase, IconColumns, IconAlert, IconTarget, IconEmptyBox, IconCheck } from '../Icons';
import AnimatedNumber from '../AnimatedNumber';

function StatCard({ Icon, label, num, decimals = 0, suffix = '', bg, color }) {
  return (
    <div className="stat-card">
      <div className="stat-icon" style={{ background: bg }}><Icon stroke={color} /></div>
      <div>
        <div className="stat-num">{typeof num === 'number' ? <AnimatedNumber value={num} decimals={decimals} suffix={suffix} /> : '—'}</div>
        <div className="stat-label">{label}</div>
      </div>
    </div>
  );
}
function MiniInfoCard({ label, value, sub }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800 }}>{value}</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 2 }}>{sub}</div>
    </div>
  );
}
function SmallStatCard({ label, val }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 22, fontWeight: 800 }}><AnimatedNumber value={val} /></div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', fontWeight: 600, marginTop: 2 }}>{label}</div>
    </div>
  );
}
function certLabel(status) { return { draft: 'Draft', pending: 'Pending Review', certified: 'Certified', rejected: 'Rejected' }[status] || 'Draft'; }

export default function Dashboard({ goPage }) {
  const { state, hasData, isReady, hasModel, currentTeam, currentUser, isSolo } = useApp();

  return state.role === 'admin' ? <AdminDashboard goPage={goPage} /> : <UserDashboard goPage={goPage} />;

  function UserDashboard() {
    const st = hasData() ? currentStats(state.data, state.columns, state.dtypes) : null;
    const team = currentTeam();
    const leader = team ? state.users.find((u) => u.id === team.leaderId) : null;
    const solo = isSolo();
    const certSub = solo
      ? 'Solo accounts skip admin approval'
      : (state.datasetCertification.status === 'rejected'
        ? (state.datasetCertification.rejectionReason || 'See Cleaning tab for details')
        : (!hasData() ? 'Upload a dataset to begin' : 'Submit from the Cleaning tab once ready'));

    return (
      <div>
        <div className="hero-card">
          <div className="hero-content">
            <div className="hero-eyebrow"><span className="live-dot" /> <span>{hasData() ? `${state.fileName} loaded — ${st.rows.toLocaleString()} rows` : 'No dataset loaded yet'}</span></div>
            <div className="hero-title">Good to see you, {(currentUser() || {}).name?.split(' ')[0] || 'Hetvi'} 👋</div>
            <div className="hero-desc">Let's analyze your data. Upload a CSV and every number on this site — stats, cleaning, model accuracy — will be computed live from it.</div>
            <div className="hero-actions">
              <button className="btn btn-lg hero-btn-light" onClick={() => goPage('datasets', 'upload')}>
                <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4" /><path d="M6 10l6-6 6 6" /><path d="M4 20h16" /></svg>
                Upload Dataset
              </button>
              <button className="btn btn-lg hero-btn-outline" onClick={() => goPage('analyses', 'models')}>View Analysis</button>
            </div>
          </div>
        </div>

        {hasData() && (
          <div className="stat-row">
            <StatCard Icon={IconDatabase} label="Rows" num={st.rows} bg="var(--gradient-soft)" color="var(--teal)" />
            <StatCard Icon={IconColumns} label="Columns" num={st.cols} bg="var(--emerald-bg)" color="var(--emerald)" />
            <StatCard Icon={IconAlert} label="Missing values" num={st.missing} bg="var(--amber-bg)" color="var(--amber)" />
            <StatCard Icon={IconTarget} label="Best accuracy" num={hasModel() ? state.bestModel.metrics.accuracy * 100 : null} decimals={hasModel() ? 1 : 0} suffix={hasModel() ? '%' : ''} bg="var(--rose-bg)" color="var(--rose)" />
          </div>
        )}

        <div className="grid grid-2" style={{ marginBottom: 'var(--sp-3)' }}>
          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head"><div><div className="section-title">Current Dataset</div><div className="section-sub">Live status of the dataset in this session</div></div></div>
            {!hasData() ? (
              <div className="empty-state" style={{ padding: '36px 10px' }}>
                <IconEmptyBox />
                <h3>No dataset yet</h3>
                <p>Upload a CSV to see live stats here.</p>
                <button className="btn btn-primary" onClick={() => goPage('datasets', 'upload')}>Upload Dataset</button>
              </div>
            ) : (
              <>
                <div className="dataset-mini">
                  <div className="proj-icon"><IconEmptyBox /></div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{state.fileName}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{st.rows.toLocaleString()} rows · {st.cols} columns</div>
                  </div>
                  <span className={'pill ' + (isReady() ? (hasModel() ? 'pill-emerald' : 'pill-amber') : 'pill-neutral')}>
                    {isReady() ? (hasModel() ? 'Model trained' : 'Ready for modeling') : 'Cleaning in progress'}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-soft)', lineHeight: 1.7 }}>
                  Target column: <b>{state.targetColumn || '—'}</b><br />
                  Missing values: <b>{st.missing.toLocaleString()}</b> ({st.missingPct.toFixed(1)}%)<br />
                  Duplicate rows: <b>{st.duplicates.toLocaleString()}</b>
                </div>
              </>
            )}
          </div>
          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head"><div><div className="section-title">Recent Activity</div><div className="section-sub">Real events from this session</div></div></div>
            <ActivityList />
          </div>
        </div>

        <div className="grid grid-3">
          {solo ? (
            <MiniInfoCard label="Account Type" value="Solo" sub="No team, no approval steps" />
          ) : (
            <MiniInfoCard label="My Team" value={team ? team.name : '—'} sub={'Team leader: ' + (leader ? leader.name : '—')} />
          )}
          <MiniInfoCard label="Recently Used Template" value={state.selectedTemplateId ? (state.templates.find((t) => t.id === state.selectedTemplateId) || {}).name : 'None selected'} sub={state.selectedTemplateId ? 'Applied to current dataset' : 'Pick one from Templates'} />
          <MiniInfoCard label="Certification Status" value={solo ? 'Not required' : certLabel(state.datasetCertification.status)} sub={certSub} />
        </div>
        <div className="grid grid-4" style={{ marginTop: 'var(--sp-3)' }}>
          {solo ? (
            <>
              <SmallStatCard label="Ready to Train" val={hasData() && isReady() ? 1 : 0} />
              <SmallStatCard label="Certified Datasets" val={state.datasetCertification.status === 'certified' ? 1 : 0} />
              <SmallStatCard label="Approval Steps" val={0} />
              <SmallStatCard label="Completed Analyses" val={hasModel() ? 1 : 0} />
            </>
          ) : (
            <>
              <SmallStatCard label="Datasets Awaiting Certification" val={state.datasetCertification.status === 'pending' ? 1 : 0} />
              <SmallStatCard label="Certified Datasets" val={state.datasetCertification.status === 'certified' ? 1 : 0} />
              <SmallStatCard label="Pending Analysis Requests" val={state.analysisRequest.status === 'pending' ? 1 : 0} />
              <SmallStatCard label="Completed Analyses" val={hasModel() ? 1 : 0} />
            </>
          )}
        </div>
      </div>
    );
  }

  function AdminDashboard() {
    const totalUsers = state.users.length;
    const totalTeams = state.teams.length;
    const totalTemplates = state.templates.length;
    const pendingCert = state.certificationQueue.filter((c) => c.status === 'pending').length;
    const pendingReq = state.analysisRequestQueue.filter((r) => r.status === 'pending').length;

    return (
      <div>
        <div className="hero-card">
          <div className="hero-content">
            <div className="hero-eyebrow"><span className="live-dot" /> Organization overview</div>
            <div className="hero-title">Admin Control Center</div>
            <div className="hero-desc">Manage teams, review dataset certifications, and approve analysis requests across the organization.</div>
            <div className="hero-actions">
              <button className="btn btn-lg hero-btn-light" onClick={() => goPage('certification')}>Review Certifications</button>
              <button className="btn btn-lg hero-btn-outline" onClick={() => goPage('requests')}>Review Requests</button>
            </div>
          </div>
        </div>

        <div className="stat-row">
          <StatCard Icon={IconDatabase} label="Total Users" num={totalUsers} bg="var(--gradient-soft)" color="var(--teal)" />
          <StatCard Icon={IconColumns} label="Teams" num={totalTeams} bg="var(--emerald-bg)" color="var(--emerald)" />
          <StatCard Icon={IconAlert} label="Pending Certifications" num={pendingCert} bg="var(--amber-bg)" color="var(--amber)" />
          <StatCard Icon={IconTarget} label="Pending Requests" num={pendingReq} bg="var(--rose-bg)" color="var(--rose)" />
        </div>

        <div className="grid grid-2">
          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head"><div><div className="section-title">Teams</div><div className="section-sub">{totalTemplates} templates published across the org</div></div></div>
            {state.teams.map((t) => (
              <div className="dataset-mini" key={t.id}>
                <div className="proj-icon"><IconEmptyBox /></div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{t.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{t.stats.datasets} datasets · {t.stats.completedAnalyses} analyses</div>
                </div>
                {t.stats.pendingCert > 0 && <span className="pill pill-amber">{t.stats.pendingCert} pending</span>}
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head"><div><div className="section-title">Admin Activity</div><div className="section-sub">Recent moderation actions</div></div></div>
            {state.adminActivityFeed.map((a, i) => (
              <div className="activity-row" key={i}>
                <div className="activity-dot"><IconCheck /></div>
                <div>
                  <div className="activity-text">{a.text}</div>
                  <div className="activity-time">{timeAgo(a.ts)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
}

function ActivityList() {
  const { state } = useApp();
  if (state.activityLog.length === 0) {
    return <div className="empty-state" style={{ padding: '28px 10px' }}><p>Nothing has happened yet — actions you take will show up here.</p></div>;
  }
  return state.activityLog.map((a, i) => (
    <div className="activity-row" key={i}>
      <div className="activity-dot"><IconCheck /></div>
      <div>
        <div className="activity-text">{a.text}</div>
        <div className="activity-time">{timeAgo(a.ts)}</div>
      </div>
    </div>
  ));
}

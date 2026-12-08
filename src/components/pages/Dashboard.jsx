import { useApp } from '../../state/store';
import { currentStats, timeAgo } from '../../lib/dataUtils';
import {
  IconDatabase, IconColumns, IconAlert, IconTarget, IconEmptyBox,
  IconCheck, IconCrown, IconZap, IconArrowRight, IconSparkle,
} from '../Icons';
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

function MiniInfoCard({ label, value, sub, onClick }) {
  return (
    <div
      className={'card' + (onClick ? ' card-clickable' : '')}
      style={{ padding: 18 }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 15.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span>{value}</span>
        {onClick && <IconArrowRight style={{ width: 15, height: 15, stroke: 'var(--teal)', flexShrink: 0 }} />}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>{sub}</div>
    </div>
  );
}

function SmallStatCard({ label, val }) {
  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ fontSize: 24, fontWeight: 800 }} className="mono"><AnimatedNumber value={val} /></div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', fontWeight: 600, marginTop: 4 }}>{label}</div>
    </div>
  );
}

function certLabel(status) {
  return { draft: 'Draft', pending: 'Pending Review', certified: 'Certified', rejected: 'Rejected' }[status] || 'Draft';
}

export default function Dashboard({ goPage }) {
  const { state, hasData, isReady, hasModel, currentTeam, currentUser, isSolo, isPro, isEnterprise } = useApp();

  return state.role === 'admin' ? <AdminDashboard goPage={goPage} /> : <UserDashboard goPage={goPage} />;

  function UserDashboard() {
    const st = hasData() ? currentStats(state.data, state.columns, state.dtypes) : null;
    const team = currentTeam();
    const leader = team ? state.users.find((u) => u.id === team.leaderId) : null;
    const solo = isSolo();
    const user = currentUser();
    const firstName = (state.authUser?.name || user?.name || 'Analyst').split(' ')[0];
    const plan = state.plan || 'free';
    const modelsUnlocked = isPro() ? 10 : 5;
    const rowLimitLabel = isEnterprise() ? 'Unlimited' : isPro() ? '500,000' : '10,000';

    const certSub = solo
      ? 'Solo accounts skip admin approval'
      : (state.datasetCertification.status === 'rejected'
        ? (state.datasetCertification.rejectionReason || 'See Cleaning tab for details')
        : (!hasData() ? 'Upload a dataset to begin' : 'Submit from the Cleaning tab once ready'));

    const steps = [
      {
        num: '01',
        title: 'Upload Dataset',
        sub: hasData() ? `${state.fileName} (${st.rows.toLocaleString()} rows)` : 'Import a CSV file from disk',
        done: hasData(),
        active: !hasData(),
        onClick: () => goPage('datasets', 'upload'),
      },
      {
        num: '02',
        title: 'Clean & Prepare',
        sub: isReady() ? '7-step pipeline complete' : (hasData() ? 'Impute, encode & scale' : 'Waiting for dataset'),
        done: isReady(),
        active: hasData() && !isReady(),
        onClick: () => goPage('datasets', 'cleaning'),
      },
      {
        num: '03',
        title: 'Train ML Models',
        sub: hasModel() ? `${state.bestModel.name} (${(state.bestModel.metrics.accuracy * 100).toFixed(1)}%)` : `${modelsUnlocked} algorithms available`,
        done: hasModel(),
        active: isReady() && !hasModel(),
        onClick: () => goPage('analyses', 'models'),
      },
      {
        num: '04',
        title: 'Visuals & Reports',
        sub: hasModel() ? 'Export PDF & interactive charts' : 'Auto-generated dashboards',
        done: false,
        active: hasModel(),
        onClick: () => goPage(hasModel() ? 'visuals' : 'reports'),
      },
    ];

    return (
      <div>
        <div className="hero-card">
          <div className="hero-content">
            <div className="hero-eyebrow">
              <span className="live-dot" />
              <span>{hasData() ? `${state.fileName} loaded — ${st.rows.toLocaleString()} rows` : 'In-Browser ML Studio Ready'}</span>
            </div>
            <div className="hero-title">Good to see you, {firstName} 👋</div>
            <div className="hero-desc">
              Upload raw CSV data, run the guided 7-step cleaning pipeline, and train up to {modelsUnlocked} machine learning models live in your browser.
            </div>
            <div className="hero-chips">
              <span className="hero-chip"><IconSparkle /> {modelsUnlocked} ML Algorithms</span>
              <span className="hero-chip"><IconDatabase /> {rowLimitLabel} Row Limit</span>
              <span className="hero-chip"><IconCheck /> {solo ? 'Instant Solo Mode' : 'Team Governance'}</span>
            </div>
            <div className="hero-actions">
              <button className="btn btn-lg hero-btn-light" onClick={() => goPage('datasets', 'upload')}>
                <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4" /><path d="M6 10l6-6 6 6" /><path d="M4 20h16" /></svg>
                {hasData() ? 'Load Another CSV' : 'Upload Dataset'}
              </button>
              <button className="btn btn-lg hero-btn-outline" onClick={() => goPage('analyses', 'models')}>
                {hasModel() ? 'View Trained Models' : 'Explore ML Models'}
              </button>
            </div>
          </div>
        </div>

        {/* Interactive 4-Step Workflow Pipeline */}
        <div className="card pipeline-card">
          <div className="panel-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="section-title">ML Workflow Pipeline</div>
              <div className="section-sub">Click any stage to jump straight into your workspace</div>
            </div>
            <span className={'pill ' + (hasModel() ? 'pill-emerald' : hasData() ? 'pill-amber' : 'pill-neutral')}>
              {hasModel() ? 'Pipeline Complete' : isReady() ? 'Ready to Train' : hasData() ? 'Cleaning Stage' : 'Step 1 of 4'}
            </span>
          </div>
          <div className="pipeline-steps">
            {steps.map((step) => (
              <button
                type="button"
                key={step.num}
                className={'pipeline-step' + (step.done ? ' done' : '') + (step.active ? ' active' : '')}
                onClick={step.onClick}
              >
                <div className="pipeline-step-top">
                  <span className="pipeline-step-num">{step.done ? <IconCheck style={{ width: 13, height: 13 }} /> : step.num}</span>
                  <IconArrowRight className="pipeline-step-arrow" />
                </div>
                <div className="pipeline-step-title">{step.title}</div>
                <div className="pipeline-step-sub">{step.sub}</div>
              </button>
            ))}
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
            <div className="panel-head">
              <div>
                <div className="section-title">Current Dataset</div>
                <div className="section-sub">Live status of the dataset in this session</div>
              </div>
              {hasData() && (
                <button className="btn btn-secondary btn-sm" onClick={() => goPage('datasets', 'overview')}>
                  Inspect
                </button>
              )}
            </div>
            {!hasData() ? (
              <div className="empty-state" style={{ padding: '30px 10px' }}>
                <IconEmptyBox />
                <h3>No dataset yet</h3>
                <p>Upload a CSV to compute live statistics, clean data, and train models.</p>
                <button className="btn btn-primary" onClick={() => goPage('datasets', 'upload')}>Upload Dataset</button>
              </div>
            ) : (
              <>
                <div className="dataset-mini">
                  <div className="proj-icon"><IconEmptyBox /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{state.fileName}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{st.rows.toLocaleString()} rows · {st.cols} columns</div>
                  </div>
                  <span className={'pill ' + (isReady() ? (hasModel() ? 'pill-emerald' : 'pill-amber') : 'pill-neutral')}>
                    {isReady() ? (hasModel() ? 'Model trained' : 'Ready for modeling') : 'Cleaning in progress'}
                  </span>
                </div>
                <div className="dataset-kv-grid">
                  <div><span>Target column</span><b>{state.targetColumn || '—'}</b></div>
                  <div><span>Missing values</span><b>{st.missing.toLocaleString()} ({st.missingPct.toFixed(1)}%)</b></div>
                  <div><span>Duplicate rows</span><b>{st.duplicates.toLocaleString()}</b></div>
                  <div><span>Data readiness</span><b>{isReady() ? 'Ready' : 'In Progress'}</b></div>
                </div>
              </>
            )}
          </div>

          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head">
              <div>
                <div className="section-title">Recent Activity</div>
                <div className="section-sub">Real events from this session</div>
              </div>
            </div>
            <ActivityList />
          </div>
        </div>

        <div className="grid grid-3">
          <MiniInfoCard
            label="Subscription Tier"
            value={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {plan === 'free' ? <IconZap style={{ width: 16, height: 16, stroke: 'var(--teal)' }} /> : <IconCrown style={{ width: 16, height: 16, stroke: 'var(--teal)' }} />}
                {plan.toUpperCase()} Plan
              </span>
            }
            sub={`${modelsUnlocked} ML models · ${rowLimitLabel} row limit`}
            onClick={() => goPage('pricing')}
          />
          {solo ? (
            <MiniInfoCard label="Account Type" value="Solo Workspace" sub="No team, no approval steps" onClick={() => goPage('settings')} />
          ) : (
            <MiniInfoCard label="My Team" value={team ? team.name : '—'} sub={'Team leader: ' + (leader ? leader.name : '—')} />
          )}
          <MiniInfoCard
            label="Active Template"
            value={state.selectedTemplateId ? (state.templates.find((t) => t.id === state.selectedTemplateId) || {}).name : 'None selected'}
            sub={state.selectedTemplateId ? 'Applied to current dataset' : 'Pick a recipe from Templates'}
            onClick={() => goPage('templates')}
          />
        </div>

        <div className="grid grid-4" style={{ marginTop: 'var(--sp-3)' }}>
          {solo ? (
            <>
              <SmallStatCard label="Ready to Train" val={hasData() && isReady() ? 1 : 0} />
              <SmallStatCard label="Certified Datasets" val={state.datasetCertification.status === 'certified' ? 1 : 0} />
              <SmallStatCard label="Saved to Cloud" val={state.savedDatasetId ? 1 : 0} />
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

        {!solo && (
          <div style={{ marginTop: 'var(--sp-3)' }}>
            <MiniInfoCard label="Certification Status" value={certLabel(state.datasetCertification.status)} sub={certSub} onClick={() => goPage('datasets', 'cleaning')} />
          </div>
        )}
      </div>
    );
  }

  function AdminDashboard() {
    const totalUsers = state.users.length;
    const totalTeams = state.teams.length;
    const totalTemplates = state.templates.length;
    const pendingCert = state.certificationQueue.filter((c) => c.status === 'pending').length;
    const pendingReq = state.analysisRequestQueue.filter((r) => r.status === 'pending').length;
    const maxDatasets = Math.max(1, ...state.teams.map((t) => t.stats.datasets || 1));

    return (
      <div>
        <div className="hero-card">
          <div className="hero-content">
            <div className="hero-eyebrow"><span className="live-dot" /> Organization overview</div>
            <div className="hero-title">Admin Control Center</div>
            <div className="hero-desc">Manage teams, review dataset certifications, and approve analysis requests across the organization.</div>
            <div className="hero-chips">
              <span className="hero-chip"><IconDatabase /> {totalUsers} Active Users</span>
              <span className="hero-chip"><IconAlert /> {pendingCert} Pending Certifications</span>
              <span className="hero-chip"><IconTarget /> {pendingReq} Pending Requests</span>
            </div>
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
            <div className="panel-head">
              <div>
                <div className="section-title">Teams Overview</div>
                <div className="section-sub">{totalTemplates} templates published across the org</div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => goPage('teams')}>All Teams</button>
            </div>
            {state.teams.map((t) => (
              <div className="dataset-mini" key={t.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="proj-icon"><IconEmptyBox /></div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{t.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{t.stats.datasets} datasets · {t.stats.completedAnalyses} analyses</div>
                  </div>
                  {t.stats.pendingCert > 0 && <span className="pill pill-amber">{t.stats.pendingCert} pending</span>}
                </div>
                <div className="perf-track">
                  <div className="perf-fill" style={{ width: `${Math.round((t.stats.datasets / maxDatasets) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head">
              <div>
                <div className="section-title">Admin Activity</div>
                <div className="section-sub">Recent moderation actions</div>
              </div>
            </div>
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

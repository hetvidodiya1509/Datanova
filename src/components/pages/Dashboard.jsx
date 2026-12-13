import { useApp } from '../../state/store';
import { currentStats, timeAgo } from '../../lib/dataUtils';
import {
  IconDatabase, IconColumns, IconAlert, IconTarget, IconEmptyBox,
  IconCheck, IconCrown, IconZap, IconArrowRight, IconSparkle,
  IconUsers, IconTeams, IconShield, IconReports,
} from '../Icons';
import AnimatedNumber from '../AnimatedNumber';
import NovaRobot from '../NovaRobot';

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

function buildAdminActivity({ certificationQueue, analysisRequestQueue, reportsList, users }) {
  const events = [];

  (certificationQueue || []).forEach((c) => {
    if (c.submittedAt) {
      events.push({
        ts: new Date(c.submittedAt).getTime(),
        text: `${c.owner} submitted "${c.name}" for dataset certification`,
      });
    }
    if (c.reviewedAt && (c.status === 'certified' || c.status === 'rejected')) {
      events.push({
        ts: new Date(c.reviewedAt).getTime(),
        text: `${c.reviewedByName || 'Admin'} ${c.status === 'certified' ? 'certified' : 'rejected'} dataset "${c.name}"`,
      });
    }
  });

  (analysisRequestQueue || []).forEach((r) => {
    if (r.submittedAt || r.createdAt) {
      events.push({
        ts: new Date(r.submittedAt || r.createdAt).getTime(),
        text: `${r.owner} submitted completed ${r.modelName || r.requestedModel || 'analysis'} (Report & Visuals) on "${r.name}" for approval`,
      });
    }
    if (r.reviewedAt && (r.status === 'approved' || r.status === 'rejected')) {
      events.push({
        ts: new Date(r.reviewedAt).getTime(),
        text: `${r.reviewedByName || 'Admin'} ${r.status} analysis & reports on "${r.name}"`,
      });
    }
  });

  (reportsList || []).forEach((rep) => {
    if (rep.createdAt) {
      events.push({
        ts: new Date(rep.createdAt).getTime(),
        text: `${rep.ownerName || 'Analyst'} saved a ${rep.type === 'dashboard' ? 'visual dashboard' : 'PDF report'} for "${rep.datasetName || rep.title || 'Dataset'}"`,
      });
    }
  });

  (users || []).forEach((u) => {
    if (u.createdAt) {
      events.push({
        ts: new Date(u.createdAt).getTime(),
        text: `Account created for ${u.name} (${u.role === 'admin' ? 'Admin' : 'Analyst'})`,
      });
    }
  });

  return events
    .filter((e) => Number.isFinite(e.ts) && e.ts > 0)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 10);
}

export default function Dashboard({ goPage }) {
  const { state } = useApp();
  return state.role === 'admin' ? <AdminDashboard goPage={goPage} /> : <UserDashboard goPage={goPage} />;
}

function UserDashboard({ goPage }) {
  const { state, hasData, isReady, hasModel, currentTeam, currentUser, isSolo, isPro, isEnterprise } = useApp();
  const st = hasData() ? currentStats(state.data, state.columns, state.dtypes) : null;
  const team = currentTeam();
  const leaderName = team?.leader?.name || null;
    const solo = isSolo();
    const unassignedTeamAnalyst = !solo && !state.authUser?.teamId;
    const user = currentUser();
    const firstName = (state.authUser?.name || user?.name || 'Analyst').split(' ')[0];
    const plan = state.plan || 'free';
    const modelsUnlocked = isPro() ? 10 : 5;
    const rowLimitLabel = isEnterprise() ? 'Unlimited' : isPro() ? '500,000' : '10,000';

    const savedDatasetsCount = (state.datasetsList || []).length;
    const certifiedDatasetsCount = (state.datasetsList || []).filter((d) => d.certification?.status === 'certified').length;
    const pendingReqsCount = (state.myRequests || []).filter((r) => r.status === 'pending').length;
    const completedAnalysesCount = (state.myRequests || []).filter((r) => r.status === 'completed').length + (hasModel() ? 1 : 0);
    const savedReportsCount = (state.reportsList || []).length;

    const certSub = solo
      ? 'Solo accounts skip admin approval'
      : (state.datasetCertification.status === 'rejected'
        ? (state.datasetCertification.rejectionReason || 'See Cleaning tab for details')
        : (state.datasetCertification.reviewNote || (!hasData() ? 'Upload a dataset to begin' : 'Submit from the Cleaning tab once ready')));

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
        {unassignedTeamAnalyst && (
          <div className="target-warn" style={{ marginBottom: 16 }}>
            You are registered as a Team Analyst, but you are not assigned to any team yet. Ask your organization administrator to assign you to a team so you can collaborate on datasets and reports.
          </div>
        )}

        <div className="hero-card">
          <div className="hero-card-inner">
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
                <span className="hero-chip"><IconCheck /> {solo ? 'Instant Solo Mode' : (team ? `Team: ${team.name}` : 'Team Workspace')}</span>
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
            <NovaRobot />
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
            <MiniInfoCard
              label="My Team"
              value={team ? team.name : 'Not assigned'}
              sub={team ? ('Team leader: ' + (leaderName || '—')) : 'Contact admin to join a team'}
              onClick={() => goPage('datasets', 'upload')}
            />
          )}
          <MiniInfoCard
            label="Active Template"
            value={state.selectedTemplateId ? (state.templates.find((t) => t.id === state.selectedTemplateId) || {}).name : 'None selected'}
            sub={state.selectedTemplateId ? 'Applied to current dataset' : 'Pick a recipe from Templates'}
            onClick={() => goPage('templates')}
          />
        </div>

        <div className="grid grid-4" style={{ marginTop: 'var(--sp-3)' }}>
          <SmallStatCard label="Saved Datasets" val={savedDatasetsCount} />
          <SmallStatCard label="Certified Datasets" val={certifiedDatasetsCount} />
          <SmallStatCard label={solo ? 'Models Ready' : 'Pending Approvals'} val={solo ? (hasData() && isReady() ? 1 : 0) : pendingReqsCount} />
          <SmallStatCard label="Saved Reports" val={savedReportsCount} />
        </div>

        <div className="grid grid-2" style={{ marginTop: 'var(--sp-3)' }}>
          <SmallStatCard label="Completed Analyses" val={completedAnalysesCount} />
          {!solo ? (
            <MiniInfoCard label="Current Dataset Status" value={certLabel(state.datasetCertification.status)} sub={certSub} onClick={() => goPage('datasets', 'cleaning')} />
          ) : (
            <MiniInfoCard label="Analysis History" value="Saved Reports & Visuals" sub="Review past PDF reports & dashboards" onClick={() => goPage('reports')} />
          )}
        </div>
      </div>
    );
}

function AdminDashboard({ goPage }) {
  const { state } = useApp();
  const totalUsers = state.users.length;
    const totalTeams = state.teams.length;
    const totalDatasets = (state.datasetsList || []).length;
    const pendingCert = state.certificationQueue.filter((c) => c.status === 'pending').length;
    const certifiedDatasets = state.certificationQueue.filter((c) => c.status === 'certified').length;
    const pendingReq = state.analysisRequestQueue.filter((r) => r.status === 'pending').length;
    const completedAnalyses = state.analysisRequestQueue.filter((r) => r.status === 'approved' || r.status === 'completed').length;
    const savedReports = state.reportsList.length;

    const maxDatasets = Math.max(1, ...state.teams.map((t) => t.stats?.datasets || 0));
    const recentEvents = buildAdminActivity(state);

    return (
      <div>
        <div className="hero-card">
          <div className="hero-card-inner">
            <div className="hero-content">
              <div className="hero-eyebrow"><span className="live-dot" /> Organization Overview</div>
              <div className="hero-title">Admin Control Center</div>
              <div className="hero-desc">Govern users and teams, certify analyst datasets, approve completed analysis reports &amp; visuals, and browse archives.</div>
              <div className="hero-chips">
                <span className="hero-chip"><IconUsers /> {totalUsers} Organization Users</span>
                <span className="hero-chip"><IconAlert /> {pendingCert} Pending Certifications</span>
                <span className="hero-chip"><IconTarget /> {pendingReq} Pending Approvals</span>
              </div>
              <div className="hero-actions">
                <button className="btn btn-lg hero-btn-light" onClick={() => goPage('certification')}>Review Certifications</button>
                <button className="btn btn-lg hero-btn-outline" onClick={() => goPage('requests')}>Review Approvals</button>
              </div>
            </div>
            <NovaRobot />
          </div>
        </div>

        {/* Real Organization Stat Cards */}
        <div className="stat-row">
          <StatCard Icon={IconUsers} label="Total Users" num={totalUsers} bg="var(--gradient-soft)" color="var(--teal)" />
          <StatCard Icon={IconTeams} label="Teams" num={totalTeams} bg="var(--emerald-bg)" color="var(--emerald)" />
          <StatCard Icon={IconDatabase} label="Total Datasets" num={totalDatasets} bg="var(--gradient-soft)" color="var(--teal)" />
          <StatCard Icon={IconShield} label="Certified Datasets" num={certifiedDatasets} bg="var(--emerald-bg)" color="var(--emerald)" />
        </div>

        <div className="stat-row">
          <StatCard Icon={IconAlert} label="Pending Certifications" num={pendingCert} bg="var(--amber-bg)" color="var(--amber)" />
          <StatCard Icon={IconTarget} label="Pending Approvals" num={pendingReq} bg="var(--rose-bg)" color="var(--rose)" />
          <StatCard Icon={IconCheck} label="Approved Analyses" num={completedAnalyses} bg="var(--gradient-soft)" color="var(--teal)" />
          <StatCard Icon={IconReports} label="Saved Reports" num={savedReports} bg="var(--amber-bg)" color="var(--amber)" />
        </div>

        {/* Clickable Pending Shortcuts */}
        <div className="grid grid-2" style={{ marginBottom: 'var(--sp-3)' }}>
          <MiniInfoCard
            label="Pending Dataset Certifications"
            value={`${pendingCert} dataset${pendingCert === 1 ? '' : 's'} waiting`}
            sub="Review missing-value stats, preview rows & approve or reject"
            onClick={() => goPage('certification')}
          />
          <MiniInfoCard
            label="Pending Analysis Approvals"
            value={`${pendingReq} submission${pendingReq === 1 ? '' : 's'} waiting`}
            sub="Inspect completed analysis metrics, PDF Report & Visual Report"
            onClick={() => goPage('requests')}
          />
        </div>

        <div className="grid grid-2">
          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head">
              <div>
                <div className="section-title">Teams Overview</div>
                <div className="section-sub">{totalTeams} active team{totalTeams === 1 ? '' : 's'} in the organization</div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => goPage('teams')}>Manage Teams</button>
            </div>
            {state.teams.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 10px' }}>
                <p>No teams yet. Create your first team from the Teams page.</p>
              </div>
            ) : (
              state.teams.map((t) => (
                <div className="dataset-mini" key={t.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div className="proj-icon"><IconTeams /></div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{t.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>
                        {t.stats?.datasets || 0} datasets · {t.stats?.completedAnalyses || 0} analyses · {t.stats?.reports || 0} reports
                      </div>
                    </div>
                    {(t.stats?.pendingCert || 0) > 0 && <span className="pill pill-amber">{t.stats.pendingCert} pending</span>}
                  </div>
                  <div className="perf-track">
                    <div className="perf-fill" style={{ width: `${Math.round(((t.stats?.datasets || 0) / maxDatasets) * 100)}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card" style={{ padding: 20 }}>
            <div className="panel-head">
              <div>
                <div className="section-title">Recent Organization Activity</div>
                <div className="section-sub">Live timeline across users, certifications, requests &amp; reports</div>
              </div>
            </div>
            {recentEvents.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 10px' }}>
                <p>No organization activity recorded yet.</p>
              </div>
            ) : (
              recentEvents.map((a, i) => (
                <div className="activity-row" key={i}>
                  <div className="activity-dot"><IconCheck /></div>
                  <div>
                    <div className="activity-text">{a.text}</div>
                    <div className="activity-time">{timeAgo(a.ts)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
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

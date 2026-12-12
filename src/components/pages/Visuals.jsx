import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { useApp } from '../../state/store';
import { analysisRequestsApi, reportsApi } from '../../lib/api';
import { computeDashboard } from '../../lib/dashboardUtils';
import { exportVisualReportPdf } from '../../lib/visualPdf';
import {
  IconEmptyBox, IconSparkle, IconDatabase, IconTarget,
  IconAnalyses, IconCheck, IconReports, IconDownload, IconSearch, IconTrash, IconClose,
} from '../Icons';

const COLORS = ['#0F9C8F', '#22D3EE', '#F0A34E', '#C13B4E'];

const TOOLTIP_STYLE = {
  background: 'rgba(15, 23, 30, 0.96)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 10,
  padding: '8px 12px',
  fontSize: 12,
  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
  color: '#E5E7EB',
};
const TOOLTIP_LABEL_STYLE = { color: '#94A3B8', marginBottom: 4, fontWeight: 600 };
const TOOLTIP_ITEM_STYLE = { color: '#E5E7EB' };

const TYPE_LABELS = {
  donut: 'Donut Split',
  bar: 'Distribution',
  hbar: 'Signal Rank',
  area: 'Trend Area',
  line: 'Rate Trend',
  stackedBar: 'Stacked Mix',
  table: 'Data Table',
};

const FILTER_TABS = [
  { id: 'all', label: 'All Visuals' },
  { id: 'distributions', label: 'Distributions' },
  { id: 'drivers', label: 'Drivers & Trends' },
  { id: 'tables', label: 'Data Tables' },
];

export default function Visuals() {
  const { state, toast, hasData, isReady, isSolo, refreshRoleData } = useApp();
  const isAdmin = state.role === 'admin';
  const isSoloAccount = !isAdmin && isSolo();

  const [archive, setArchive] = useState([]);
  const [archiveLoading, setArchiveLoading] = useState(true);
  const [viewingArchived, setViewingArchived] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [targetFilter, setTargetFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const [saved, setSaved] = useState(null);
  const [preferFresh, setPreferFresh] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [layout, setLayout] = useState('classic');
  const [filter, setFilter] = useState('all');

  const loadArchive = async () => {
    setArchiveLoading(true);
    try {
      const { reports } = await reportsApi.list('dashboard');
      setArchive(reports || []);
    } catch {
      setArchive([]);
    } finally {
      setArchiveLoading(false);
    }
  };

  useEffect(() => {
    loadArchive();
  }, [state.role, state.authUser?.id]);

  useEffect(() => {
    if (isAdmin || !state.savedDatasetId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    reportsApi.getByDataset(state.savedDatasetId)
      .then(({ report }) => {
        if (cancelled) return;
        setSaved(report);
        setLayout(report.layoutTemplate || 'classic');
      })
      .catch(() => { if (!cancelled) setSaved(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [isAdmin, state.savedDatasetId]);

  const userOptions = useMemo(() => Array.from(new Set(archive.map((r) => r.ownerName).filter(Boolean))).sort(), [archive]);
  const teamOptions = useMemo(() => Array.from(new Set(archive.map((r) => r.teamName).filter(Boolean))).sort(), [archive]);
  const targetOptions = useMemo(() => Array.from(new Set(archive.map((r) => r.targetColumn).filter(Boolean))).sort(), [archive]);

  const filteredArchive = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archive.filter((r) => {
      if (userFilter !== 'all' && r.ownerName !== userFilter) return false;
      if (teamFilter !== 'all' && r.teamName !== teamFilter) return false;
      if (targetFilter !== 'all' && r.targetColumn !== targetFilter) return false;
      if (dateFilter && r.createdAt && !new Date(r.createdAt).toISOString().startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        (r.title || '').toLowerCase().includes(q)
        || (r.datasetName || '').toLowerCase().includes(q)
        || (r.ownerName || '').toLowerCase().includes(q)
        || (r.teamName || '').toLowerCase().includes(q)
        || (r.targetColumn || '').toLowerCase().includes(q)
      );
    });
  }, [archive, search, userFilter, teamFilter, targetFilter, dateFilter]);

  const reportData = state.preScaleData && state.preScaleData.length ? state.preScaleData : state.data;
  const reportColumns = state.preScaleColumns && state.preScaleColumns.length ? state.preScaleColumns : state.columns;
  const fresh = useMemo(() => {
    if (isAdmin || !hasData() || !isReady()) return { ok: false, reason: null };
    return computeDashboard(reportData, reportColumns, state.dtypes, state.targetColumn);
  }, [isAdmin, reportData, reportColumns, state.dtypes, state.targetColumn, hasData, isReady]);

  const savedHasUpgraded = saved && Array.isArray(saved.charts) && saved.charts.some((c) => c.type === 'donut' || c.type === 'hbar');
  const liveView = (!preferFresh && savedHasUpgraded) ? saved : (fresh.ok ? fresh : saved);

  const openArchivedDashboard = async (item) => {
    try {
      const { report } = await reportsApi.get(item.id);
      setViewingArchived(report);
      setFilter('all');
    } catch (err) {
      toast(err.message || 'Could not open saved visual dashboard.');
    }
  };

  const confirmDeleteDashboard = async () => {
    if (!deleteTarget) return;
    try {
      await reportsApi.remove(deleteTarget.id);
      toast('Visual dashboard deleted.');
      if (viewingArchived?.id === deleteTarget.id) setViewingArchived(null);
      if (saved?.id === deleteTarget.id) setSaved(null);
      setDeleteTarget(null);
      await loadArchive();
      refreshRoleData();
    } catch (err) {
      toast(err.message || 'Could not delete visual dashboard.');
    }
  };

  const saveDashboard = async () => {
    if (!state.savedDatasetId) { toast('Save the dataset first, from Datasets → Cleaning.'); return; }
    if (!fresh.ok) { toast(fresh.reason || 'Nothing to save yet.'); return; }
    if (state.savedDatasetReadOnly) { toast('Teammate datasets are read-only.'); return; }
    setSaving(true);
    try {
      const { report } = await reportsApi.save({
        type: 'dashboard',
        datasetId: state.savedDatasetId,
        title: `${state.fileName} — Visual Dashboard`,
        datasetName: state.fileName,
        layoutTemplate: layout,
        targetColumn: fresh.targetColumn,
        kpis: fresh.kpis,
        charts: fresh.charts,
        insights: fresh.insights,
        approvalStatus: isSolo() ? 'approved' : 'pending',
      });
      setSaved(report);
      setPreferFresh(false);
      if (!isSolo() && state.datasetCertification.status === 'certified') {
        try {
          await analysisRequestsApi.create({
            datasetId: state.savedDatasetId,
            visualReportId: report.id,
            targetColumn: fresh.targetColumn,
            modelName: state.bestModel?.name || null,
            mainResult: state.bestModel ? `${(state.bestModel.metrics.accuracy * 100).toFixed(1)}% accuracy` : null,
            metrics: state.bestModel?.metrics || null,
            trainedOnRows: state.trainedOnRows || 0,
          });
        } catch {
          // non-fatal
        }
      }
      await loadArchive();
      refreshRoleData();
      toast(!isSolo() && state.datasetCertification.status === 'certified'
        ? 'Visual dashboard saved and sent to Admin for approval.'
        : 'Visual dashboard saved.');
    } catch (err) {
      toast(err.message || 'Could not save dashboard.');
    } finally {
      setSaving(false);
    }
  };

  const changeLayout = async (next) => {
    if (state.savedDatasetReadOnly || viewingArchived) return;
    setLayout(next);
    if (saved) {
      try {
        const { report } = await reportsApi.setLayout(saved.id, next);
        setSaved(report);
      } catch (err) {
        toast(err.message || 'Could not update layout.');
      }
    }
  };

  const handleExportPdf = async (targetView, titleName, metaObj) => {
    if (!targetView) return;
    setExportingPdf(true);
    try {
      await exportVisualReportPdf({
        fileName: titleName || state.fileName || 'Dashboard',
        targetColumn: targetView.targetColumn || state.targetColumn,
        meta: metaObj || null,
        view: targetView,
      });
      toast('Visual PDF report downloaded.');
    } catch (err) {
      toast(err?.message || 'Could not generate visual PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const renderDashboardView = (view, { readOnlyView, titleText, metaObj, onBack, ownerName, teamName }) => {
    const activeLayout = readOnlyView ? (view.layoutTemplate || 'classic') : layout;
    const isCompact = activeLayout === 'compact';
    const isWide = activeLayout === 'wide';

    const allCharts = (view.charts || []).map((chart, origIdx) => ({ chart, origIdx }));
    const visibleCharts = allCharts.filter(({ chart: c }) => {
      if (filter === 'all') return true;
      const cat = c.category || (c.type === 'table' ? 'tables' : (c.type === 'line' || c.type === 'area' || c.type === 'hbar' ? 'drivers' : 'distributions'));
      return cat === filter;
    });
    const kpiIcons = [IconDatabase, IconTarget, IconAnalyses, IconSparkle, IconReports];

    return (
      <div className="visuals-page">
        <div className="card visual-banner">
          <div className="visual-banner-left">
            <div className="visual-banner-eyebrow">
              <span className="pill pill-gradient">Visual Analytics</span>
              {readOnlyView ? (
                <span className="pill pill-neutral">Read-only Archive</span>
              ) : (
                <span className={'pill ' + (saved ? 'pill-emerald' : 'pill-neutral')}>
                  <IconCheck style={{ width: 11, height: 11 }} />
                  {saved ? 'Saved Dashboard' : 'Live Preview'}
                </span>
              )}
            </div>
            <h2 className="visual-banner-title">{titleText}</h2>
            <div className="visual-banner-meta">
              <span>Target Outcome: <b>{view.targetColumn || state.targetColumn || '—'}</b></span>
              {ownerName && !isSoloAccount && (
                <>
                  <span>·</span>
                  <span>By <b>{ownerName}</b> ({teamName || 'Solo'})</span>
                </>
              )}
              {metaObj && (
                <>
                  <span>·</span>
                  <span><b>{metaObj.total.toLocaleString()}</b> rows</span>
                  <span>·</span>
                  <span><b>{metaObj.numericColsCount}</b> numeric drivers</span>
                </>
              )}
              <span>·</span>
              <span><b>{(view.charts || []).length}</b> visuals</span>
            </div>
          </div>

          <div className="visual-banner-actions">
            {onBack && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
                Back to List
              </button>
            )}
            {!readOnlyView && (
              <>
                <select className="select-box" style={{ width: 'auto' }} value={layout} onChange={(e) => changeLayout(e.target.value)}>
                  <option value="classic">Classic Grid</option>
                  <option value="wide">Wide Showcase</option>
                  <option value="compact">Compact Stack</option>
                </select>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPreferFresh(true); toast('Visuals refreshed from dataset.'); }}>
                  Refresh
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={exportingPdf}
              onClick={() => handleExportPdf(view, titleText, metaObj)}
            >
              <IconDownload stroke="currentColor" />
              {exportingPdf ? 'Building PDF…' : 'Export PDF'}
            </button>
            {!readOnlyView && (
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={saveDashboard}>
                {saving ? 'Saving…' : (!isSolo() && state.datasetCertification.status === 'certified'
                  ? 'Save & Send for Approval'
                  : (saved ? 'Regenerate & Save' : 'Save Dashboard'))}
              </button>
            )}
          </div>
        </div>

        <div className="visual-kpi-grid">
          {(view.kpis || []).map((k, idx) => {
            const Icon = kpiIcons[idx % kpiIcons.length];
            const isRate = k.label.toLowerCase().includes('rate') && String(k.value).includes('%');
            const pctVal = isRate ? Math.min(100, Math.max(0, parseFloat(k.value) || 0)) : null;
            return (
              <div className="card visual-kpi-card" key={k.label}>
                <div className="visual-kpi-top">
                  <span className="perf-label" style={{ marginBottom: 0 }}>{k.label}</span>
                  <span className="visual-kpi-icon"><Icon /></span>
                </div>
                <div className="perf-num visual-kpi-val">{k.value}</div>
                {pctVal !== null && (
                  <div className="perf-track" style={{ marginTop: 8 }}>
                    <div className="perf-fill" style={{ width: `${pctVal}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="card visual-insights-card">
          <div className="panel-head" style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="visual-insight-badge"><IconSparkle /></div>
              <div>
                <div className="section-title">Executive Findings</div>
                <div className="section-sub">Key patterns extracted from the dataset</div>
              </div>
            </div>
            <span className="pill pill-neutral">{(view.insights || []).length} Insights</span>
          </div>
          <div className="visual-insights-grid">
            {(view.insights || []).map((line, i) => (
              <div className="visual-insight-item" key={i}>
                <span className="visual-insight-num">{String(i + 1).padStart(2, '0')}</span>
                <p>{line}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="visual-toolbar">
          <div className="tabs" style={{ marginBottom: 0 }}>
            {FILTER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={'tab-btn' + (filter === t.id ? ' active' : '')}
                onClick={() => setFilter(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="section-sub">Showing {visibleCharts.length} of {(view.charts || []).length} visualizations</div>
        </div>

        <div
          className="visual-charts-grid"
          style={{
            gridTemplateColumns: isCompact
              ? '1fr'
              : isWide
                ? 'repeat(auto-fit, minmax(460px, 1fr))'
                : 'repeat(auto-fit, minmax(380px, 1fr))',
          }}
        >
          {visibleCharts.map(({ chart, origIdx }) => (
            <ChartPanel key={chart.title + '-' + origIdx} chart={chart} compact={isCompact} />
          ))}
        </div>
      </div>
    );
  };

  const renderArchiveTable = () => (
    <div style={{ marginTop: !isAdmin && hasData() && liveView ? 28 : 0 }}>
      <div className="panel-head" style={{ marginBottom: 12 }}>
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>
            {isAdmin ? 'Saved Visual Reports Archive' : (isSoloAccount ? 'Saved Visual Dashboards' : 'Saved & Team Visual Dashboards')}
          </div>
          <div className="section-sub">
            {isAdmin
              ? 'Read-only organization gallery of visual dashboards created by analysts. Open to inspect charts or delete outdated records.'
              : (isSoloAccount
                ? 'Visual dashboards saved from your datasets.'
                : 'Dashboards saved by you or shared within your team.')}
          </div>
        </div>
        <span className="pill pill-neutral">{filteredArchive.length} Dashboard{filteredArchive.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div className="table-toolbar" style={{ marginBottom: 0 }}>
          <div className="table-search">
            <IconSearch />
            <input
              placeholder={isSoloAccount ? 'Search title, dataset, target…' : 'Search title, dataset, user, target…'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!isSoloAccount && userOptions.length > 0 && (
            <select className="select-box" style={{ width: 'auto' }} value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
              <option value="all">All Users</option>
              {userOptions.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          )}
          {!isSoloAccount && teamOptions.length > 0 && (
            <select className="select-box" style={{ width: 'auto' }} value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
              <option value="all">All Teams</option>
              {teamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          {targetOptions.length > 0 && (
            <select className="select-box" style={{ width: 'auto' }} value={targetFilter} onChange={(e) => setTargetFilter(e.target.value)}>
              <option value="all">All Targets</option>
              {targetOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <input type="date" className="select-box" style={{ width: 'auto' }} value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
        </div>
      </div>

      {archiveLoading ? (
        <div className="card" style={{ padding: 20 }}><div className="section-sub">Loading saved visual reports…</div></div>
      ) : filteredArchive.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <IconEmptyBox />
            <h3>No saved visual dashboards</h3>
            <p>{isAdmin ? 'Visual dashboards saved by analysts will appear here for inspection.' : 'Load a cleaned dataset and click Save Dashboard to store visuals here.'}</p>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  {!isSoloAccount && <th>Created By</th>}
                  {!isSoloAccount && <th>Team</th>}
                  <th>Dataset Used</th>
                  <th>Target</th>
                  <th>Charts</th>
                  {!isSoloAccount && <th>Approval</th>}
                  <th>Date</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredArchive.map((rep) => {
                  const canDelete = isAdmin || rep.isOwner !== false;
                  const appStatus = rep.approvalStatus || 'draft';
                  const appPill = appStatus === 'approved' ? 'pill-emerald' : (appStatus === 'rejected' ? 'pill-rose' : (appStatus === 'pending' ? 'pill-amber' : 'pill-neutral'));
                  return (
                    <tr key={rep.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{rep.title || rep.datasetName || 'Visual Dashboard'}</div>
                        {!isAdmin && !isSoloAccount && rep.isOwner === false && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>Team · Read-only</div>
                        )}
                      </td>
                      {!isSoloAccount && <td>{rep.ownerName || '—'}</td>}
                      {!isSoloAccount && <td>{rep.teamName || 'Solo'}</td>}
                      <td>{rep.datasetName || '—'}</td>
                      <td><span className="pill pill-neutral">{rep.targetColumn || '—'}</span></td>
                      <td>{rep.chartCount ?? (rep.charts?.length || 0)}</td>
                      {!isSoloAccount && (
                        <td>
                          <span className={'pill ' + appPill} style={{ textTransform: 'capitalize' }}>
                            {appStatus}
                          </span>
                        </td>
                      )}
                      <td style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                        {rep.createdAt ? new Date(rep.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openArchivedDashboard(rep)}>
                            Open
                          </button>
                          {canDelete && (
                            <button type="button" className="btn btn-danger btn-sm" title="Delete visual dashboard" onClick={() => setDeleteTarget(rep)}>
                              <IconTrash stroke="currentColor" style={{ width: 13, height: 13 }} /> Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  // If inspecting a saved dashboard from the archive (Admin always opens read-only; Analyst opens teammate read-only or own)
  if (viewingArchived) {
    return (
      <>
        {renderDashboardView(viewingArchived, {
          readOnlyView: isAdmin || viewingArchived.isOwner === false,
          titleText: viewingArchived.title || viewingArchived.datasetName || 'Saved Visual Dashboard',
          metaObj: null,
          ownerName: viewingArchived.ownerName,
          teamName: viewingArchived.teamName,
          onBack: () => setViewingArchived(null),
        })}
      </>
    );
  }

  return (
    <div>
      {!isAdmin && hasData() && isReady() && !loading && liveView && renderDashboardView(liveView, {
        readOnlyView: Boolean(state.savedDatasetReadOnly),
        titleText: state.fileName,
        metaObj: fresh.ok ? fresh.meta : null,
      })}

      {!isAdmin && hasData() && !isReady() && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="empty-state">
            <IconEmptyBox /><h3>Dataset not cleaned yet</h3><p>Finish the Cleaning pipeline in Datasets before generating a live visual dashboard.</p>
          </div>
        </div>
      )}

      {!isAdmin && hasData() && isReady() && !loading && !liveView && fresh.reason && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="empty-state">
            <IconEmptyBox /><h3>Can't build live dashboard yet</h3><p>{fresh.reason}</p>
          </div>
        </div>
      )}

      {(isAdmin || archive.length > 0 || archiveLoading || !hasData()) && renderArchiveTable()}

      {deleteTarget && (
        <div className="checkout-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="checkout-modal" onClick={(e) => e.stopPropagation()}>
            <div className="checkout-header">
              <div className="checkout-title-wrap">
                <div className="checkout-title">Delete Visual Dashboard?</div>
                <div className="section-sub">{deleteTarget.title || deleteTarget.datasetName}</div>
              </div>
              <button type="button" className="checkout-close-btn" onClick={() => setDeleteTarget(null)} aria-label="Close">
                <IconClose stroke="currentColor" />
              </button>
            </div>
            <div className="checkout-body">
              <div className="checkout-form">
                <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
                  This permanently deletes the saved visual dashboard record. The underlying dataset stays intact.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
                  <button type="button" className="btn btn-danger" onClick={confirmDeleteDashboard}>Confirm Delete</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ChartPanel({ chart, compact }) {
  const height = compact ? 230 : 270;
  const typeLabel = TYPE_LABELS[chart.type] || 'Chart';

  if (chart.type === 'table') {
    const rateIdx = chart.columns.findIndex((c) => String(c).toLowerCase() === 'rate');
    return (
      <div className="card visual-chart-card" style={{ gridColumn: compact ? undefined : '1 / -1' }}>
        <div className="visual-chart-head">
          <div>
            <div className="section-title" style={{ fontSize: 15 }}>{chart.title}</div>
            {chart.explanation && <div className="section-sub">{chart.explanation}</div>}
          </div>
          <span className="pill pill-neutral">{typeLabel}</span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead><tr>{chart.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {chart.rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => {
                    if (ci === rateIdx && typeof cell === 'string' && cell.endsWith('%')) {
                      const pct = Math.min(100, Math.max(0, parseFloat(cell) || 0));
                      return (
                        <td key={ci}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="perf-track" style={{ width: 64, flexShrink: 0 }}>
                              <div className="perf-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="mono" style={{ fontWeight: 700 }}>{cell}</span>
                          </div>
                        </td>
                      );
                    }
                    return <td key={ci}>{cell}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const totalDonut = chart.type === 'donut'
    ? (chart.data || []).reduce((acc, d) => acc + (Number(d[chart.yKeys[0]]) || 0), 0)
    : 0;

  return (
    <div className="card visual-chart-card">
      <div className="visual-chart-head">
        <div className="section-title" style={{ fontSize: 15 }}>{chart.title}</div>
        <span className="pill pill-neutral">{typeLabel}</span>
      </div>

      <div className="visual-chart-body">
        <ResponsiveContainer width="100%" height={height}>
          {chart.type === 'donut' ? (
            <PieChart>
              <Pie
                data={chart.data}
                dataKey={chart.yKeys[0]}
                nameKey={chart.xKey}
                cx="50%"
                cy="50%"
                innerRadius={compact ? 54 : 66}
                outerRadius={compact ? 84 : 98}
                paddingAngle={4}
                stroke="none"
              >
                {(chart.data || []).map((_, idx) => (
                  <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <text x="50%" y="47%" textAnchor="middle" dominantBaseline="central" fill="var(--text)" style={{ fontSize: 20, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
                {totalDonut.toLocaleString()}
              </text>
              <text x="50%" y="56%" textAnchor="middle" dominantBaseline="central" fill="var(--text-faint)" style={{ fontSize: 11, fontWeight: 700 }}>
                TOTAL ROWS
              </text>
            </PieChart>
          ) : chart.type === 'area' ? (
            <AreaChart data={chart.data}>
              <defs>
                <linearGradient id="dnAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22D3EE" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#0F9C8F" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" />
              <XAxis dataKey={chart.xKey} tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
              <YAxis tick={{ fontSize: 11 }} stroke="var(--text-faint)" unit="%" />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={TOOLTIP_LABEL_STYLE}
                itemStyle={TOOLTIP_ITEM_STYLE}
                cursor={{ stroke: 'var(--teal)', strokeWidth: 1, strokeDasharray: '4 4' }}
              />
              {chart.yKeys.map((k) => (
                <Area key={k} type="monotone" dataKey={k} stroke="#22D3EE" strokeWidth={2.5} fill="url(#dnAreaFill)" dot={{ r: 3.5, fill: '#0F9C8F', strokeWidth: 2, stroke: '#22D3EE' }} />
              ))}
            </AreaChart>
          ) : chart.type === 'hbar' ? (
            <BarChart data={chart.data} layout="vertical" margin={{ left: 16, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11 }} stroke="var(--text-faint)" unit="%" />
              <YAxis type="category" dataKey={chart.xKey} width={110} tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={TOOLTIP_LABEL_STYLE}
                itemStyle={TOOLTIP_ITEM_STYLE}
                cursor={{ fill: 'rgba(15, 156, 143, 0.12)' }}
              />
              {chart.yKeys.map((k) => (
                <Bar key={k} dataKey={k} fill="#0F9C8F" radius={[0, 6, 6, 0]} barSize={18}>
                  {(chart.data || []).map((_, idx) => (
                    <Cell key={idx} fill={idx === 0 ? '#22D3EE' : '#0F9C8F'} />
                  ))}
                </Bar>
              ))}
            </BarChart>
          ) : chart.type === 'line' ? (
            <LineChart data={chart.data}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" />
              <XAxis dataKey={chart.xKey} tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
              <YAxis tick={{ fontSize: 11 }} stroke="var(--text-faint)" unit="%" />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={TOOLTIP_LABEL_STYLE}
                itemStyle={TOOLTIP_ITEM_STYLE}
                cursor={{ stroke: 'var(--teal)', strokeWidth: 1, strokeDasharray: '4 4' }}
              />
              {chart.yKeys.map((k, i) => (
                <Line key={k} type="monotone" dataKey={k} stroke={COLORS[i % COLORS.length]} strokeWidth={2.5} dot={{ r: 3.5 }} />
              ))}
            </LineChart>
          ) : (
            <BarChart data={chart.data}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" />
              <XAxis dataKey={chart.xKey} tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
              <YAxis tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={TOOLTIP_LABEL_STYLE}
                itemStyle={TOOLTIP_ITEM_STYLE}
                cursor={{ fill: 'rgba(15, 156, 143, 0.12)' }}
              />
              {chart.type === 'stackedBar' && <Legend wrapperStyle={{ fontSize: 12 }} />}
              {chart.yKeys.map((k, i) => (
                <Bar
                  key={k}
                  dataKey={k}
                  fill={COLORS[i % COLORS.length]}
                  stackId={chart.type === 'stackedBar' ? 'a' : undefined}
                  radius={chart.type === 'stackedBar' ? (i === chart.yKeys.length - 1 ? [4, 4, 0, 0] : 0) : [6, 6, 0, 0]}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      {chart.explanation && (
        <div className="visual-chart-caption">{chart.explanation}</div>
      )}
    </div>
  );
}

import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { useApp } from '../../state/store';
import { reportsApi } from '../../lib/api';
import { computeDashboard } from '../../lib/dashboardUtils';
import { exportVisualReportPdf } from '../../lib/visualPdf';
import {
  IconEmptyBox, IconSparkle, IconDatabase, IconTarget,
  IconAnalyses, IconCheck, IconReports, IconDownload,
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
  const { state, toast, hasData, isReady } = useApp();
  const [saved, setSaved] = useState(null);
  const [preferFresh, setPreferFresh] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [layout, setLayout] = useState('classic');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (!state.savedDatasetId) { setLoading(false); return; }
    let cancelled = false;
    reportsApi.getByDataset(state.savedDatasetId)
      .then(({ report }) => {
        if (cancelled) return;
        setSaved(report);
        setLayout(report.layoutTemplate || 'classic');
      })
      .catch(() => { /* no saved dashboard yet */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [state.savedDatasetId]);

  const reportData = state.preScaleData && state.preScaleData.length ? state.preScaleData : state.data;
  const reportColumns = state.preScaleColumns && state.preScaleColumns.length ? state.preScaleColumns : state.columns;
  const fresh = useMemo(() => {
    if (!hasData() || !isReady()) return { ok: false, reason: null };
    return computeDashboard(reportData, reportColumns, state.dtypes, state.targetColumn);
  }, [reportData, reportColumns, state.dtypes, state.targetColumn, hasData, isReady]);

  // If a previously saved dashboard only had legacy charts (no donut/hbar), prefer the richer fresh computation automatically unless saved already has the upgraded charts
  const savedHasUpgraded = saved && Array.isArray(saved.charts) && saved.charts.some((c) => c.type === 'donut' || c.type === 'hbar');
  const view = (!preferFresh && savedHasUpgraded) ? saved : (fresh.ok ? fresh : saved);

  const saveDashboard = async () => {
    if (!state.savedDatasetId) { toast('Save the dataset first, from Datasets → Cleaning.'); return; }
    if (!fresh.ok) { toast(fresh.reason || 'Nothing to save yet.'); return; }
    setSaving(true);
    try {
      const { report } = await reportsApi.save({
        datasetId: state.savedDatasetId,
        layoutTemplate: layout,
        targetColumn: fresh.targetColumn,
        kpis: fresh.kpis,
        charts: fresh.charts,
        insights: fresh.insights,
      });
      setSaved(report);
      setPreferFresh(false);
      toast('Visual dashboard saved.');
    } catch (err) {
      toast(err.message || 'Could not save dashboard.');
    } finally {
      setSaving(false);
    }
  };

  const changeLayout = async (next) => {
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

  const handleExportPdf = async () => {
    if (!view) return;
    setExportingPdf(true);
    try {
      await exportVisualReportPdf({
        fileName: state.fileName,
        targetColumn: view.targetColumn || state.targetColumn,
        meta: fresh.ok ? fresh.meta : null,
        view,
      });
      toast('Visual PDF report downloaded.');
    } catch (err) {
      toast(err?.message || 'Could not generate visual PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  if (!hasData()) {
    return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>No dataset loaded</h3><p>Upload and clean a CSV first, then come back here for an interactive visual dashboard.</p></div></div>;
  }
  if (!isReady()) {
    return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>Dataset not cleaned yet</h3><p>Finish the Cleaning pipeline in Datasets before generating a visual dashboard.</p></div></div>;
  }
  if (loading) {
    return <div className="card"><div className="empty-state"><p>Building visual dashboard…</p></div></div>;
  }
  if (!view) {
    return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>Can't build a dashboard yet</h3><p>{fresh.reason}</p></div></div>;
  }

  const isCompact = layout === 'compact';
  const isWide = layout === 'wide';

  const allCharts = (view.charts || []).map((chart, origIdx) => ({ chart, origIdx }));
  const visibleCharts = allCharts.filter(({ chart: c }) => {
    if (filter === 'all') return true;
    const cat = c.category || (c.type === 'table' ? 'tables' : (c.type === 'line' || c.type === 'area' || c.type === 'hbar' ? 'drivers' : 'distributions'));
    return cat === filter;
  });

  const kpiIcons = [IconDatabase, IconTarget, IconAnalyses, IconSparkle, IconReports];

  return (
    <div className="visuals-page">
      {/* Executive Report Header Banner */}
      <div className="card visual-banner">
        <div className="visual-banner-left">
          <div className="visual-banner-eyebrow">
            <span className="pill pill-gradient">Visual Analytics</span>
            <span className={'pill ' + (saved ? 'pill-emerald' : 'pill-neutral')}>
              <IconCheck style={{ width: 11, height: 11 }} />
              {saved ? 'Saved Dashboard' : 'Live Preview'}
            </span>
          </div>
          <h2 className="visual-banner-title">{state.fileName}</h2>
          <div className="visual-banner-meta">
            <span>Target Outcome: <b>{view.targetColumn || state.targetColumn || '—'}</b></span>
            {fresh.ok && fresh.meta && (
              <>
                <span>·</span>
                <span><b>{fresh.meta.total.toLocaleString()}</b> rows</span>
                <span>·</span>
                <span><b>{fresh.meta.numericColsCount}</b> numeric drivers</span>
                <span>·</span>
                <span><b>{view.charts.length}</b> visuals</span>
              </>
            )}
          </div>
        </div>

        <div className="visual-banner-actions">
          <select className="select-box" style={{ width: 'auto' }} value={layout} onChange={(e) => changeLayout(e.target.value)}>
            <option value="classic">Classic Grid</option>
            <option value="wide">Wide Showcase</option>
            <option value="compact">Compact Stack</option>
          </select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPreferFresh(true); toast('Visuals refreshed from dataset.'); }}>
            Refresh
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={exportingPdf} onClick={handleExportPdf}>
            <IconDownload />
            {exportingPdf ? 'Building PDF…' : 'Export PDF'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={saveDashboard}>
            {saving ? 'Saving…' : (saved ? 'Regenerate & Save' : 'Save Dashboard')}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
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

      {/* Executive Insights */}
      <div className="card visual-insights-card">
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="visual-insight-badge"><IconSparkle /></div>
            <div>
              <div className="section-title">Executive Findings</div>
              <div className="section-sub">Key patterns automatically extracted from your dataset</div>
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

      {/* Section Filter Tabs */}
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

      {/* Charts Grid */}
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
          <ChartPanel
            key={chart.title + '-' + origIdx}
            chart={chart}
            compact={isCompact}
          />
        ))}
      </div>
    </div>
  );
}

function ChartPanel({ chart, compact }) {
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

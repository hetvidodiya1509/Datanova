import { useState, useEffect, useMemo } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useApp } from '../../state/store';
import { reportsApi } from '../../lib/api';
import { computeDashboard } from '../../lib/dashboardUtils';
import { IconEmptyBox, IconSparkle } from '../Icons';

const COLORS = ['var(--teal)', 'var(--cyan)', '#F0A34E', '#C13B4E'];

// Dark, translucent tooltip box with a soft shadow — replaces the default
// washed-out white recharts tooltip so it actually reads well on a dark theme.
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

export default function Visuals() {
  const { state, toast, hasData, isReady } = useApp();
  const [saved, setSaved] = useState(null);   // report loaded from MongoDB, if any
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [layout, setLayout] = useState('classic');

  // Try to load a previously saved dashboard first (instant, no recompute).
  useEffect(() => {
    if (!state.savedDatasetId) { setLoading(false); return; }
    let cancelled = false;
    reportsApi.getByDataset(state.savedDatasetId)
      .then(({ report }) => {
        if (cancelled) return;
        setSaved(report);
        setLayout(report.layoutTemplate || 'classic');
      })
      .catch(() => { /* no saved dashboard yet — that's fine, we'll compute fresh */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [state.savedDatasetId]);

  // Freshly computed version from whatever's currently loaded in state —
  // used whenever there's no saved version yet, or after "Regenerate".
  // Uses the pre-scaling snapshot (real units) rather than state.data,
  // which is z-scored after the Scaling cleaning step — falls back to
  // state.data/state.columns if no snapshot exists yet.
  const reportData = state.preScaleData && state.preScaleData.length ? state.preScaleData : state.data;
  const reportColumns = state.preScaleColumns && state.preScaleColumns.length ? state.preScaleColumns : state.columns;
  const fresh = useMemo(() => {
    if (!hasData() || !isReady()) return { ok: false, reason: null };
    return computeDashboard(reportData, reportColumns, state.dtypes, state.targetColumn);
  }, [reportData, reportColumns, state.dtypes, state.targetColumn, hasData, isReady]);

  const view = saved || (fresh.ok ? fresh : null);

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
      toast('Dashboard saved.');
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

  if (!hasData()) {
    return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>No dataset loaded</h3><p>Upload and clean a CSV first, then come back here for a visual breakdown.</p></div></div>;
  }
  if (!isReady()) {
    return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>Dataset not cleaned yet</h3><p>Finish the Cleaning pipeline in Datasets before generating a dashboard.</p></div></div>;
  }
  if (loading) {
    return <div className="card"><div className="empty-state"><p>Loading…</p></div></div>;
  }
  if (!view) {
    return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>Can't build a dashboard yet</h3><p>{fresh.reason}</p></div></div>;
  }

  const isCompact = layout === 'compact';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>Visual Reports</div>
          <div className="section-sub">Auto-generated from {state.fileName}{saved ? ' · saved' : ' · not saved yet'}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="select-box" style={{ width: 'auto' }} value={layout} onChange={(e) => changeLayout(e.target.value)}>
            <option value="classic">Classic Layout</option>
            <option value="compact">Compact Layout</option>
          </select>
          <button className="btn btn-primary btn-sm" disabled={saving} onClick={saveDashboard}>
            {saving ? 'Saving…' : (saved ? 'Regenerate & Save' : 'Save Dashboard')}
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        {view.kpis.map((k) => (
          <div className="card perf-card" key={k.label}>
            <div className="perf-label">{k.label}</div>
            <div className="perf-num">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Insights */}
      <div className="card explain-card" style={{ marginBottom: 20 }}>
        <div className="section-title" style={{ marginBottom: 12 }}>Key Insights</div>
        <ul className="ai-list">
          {view.insights.map((line, i) => <li key={i}><IconSparkle />{line}</li>)}
        </ul>
      </div>

      {/* Charts */}
      <div style={{ display: 'grid', gridTemplateColumns: isCompact ? '1fr' : 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        {view.charts.map((chart, i) => <ChartPanel key={i} chart={chart} compact={isCompact} />)}
      </div>
    </div>
  );
}

function ChartPanel({ chart, compact }) {
  const height = compact ? 220 : 260;

  if (chart.type === 'table') {
    return (
      <div className="card" style={{ padding: 20, gridColumn: compact ? undefined : '1 / -1' }}>
        <div className="section-title" style={{ fontSize: 15, marginBottom: 12 }}>{chart.title}</div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead><tr>{chart.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {chart.rows.map((row, ri) => (
                <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="card" style={{ padding: 20 }}>
      <div className="section-title" style={{ fontSize: 15, marginBottom: 12 }}>{chart.title}</div>
      <ResponsiveContainer width="100%" height={height}>
        {chart.type === 'line' ? (
          <LineChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" />
            <XAxis dataKey={chart.xKey} tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
            <YAxis tick={{ fontSize: 11 }} stroke="var(--text-faint)" />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelStyle={TOOLTIP_LABEL_STYLE}
              itemStyle={TOOLTIP_ITEM_STYLE}
              cursor={{ stroke: 'var(--teal)', strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            {chart.yKeys.map((k, i) => <Line key={k} type="monotone" dataKey={k} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 3 }} />)}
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
              <Bar key={k} dataKey={k} fill={COLORS[i % COLORS.length]} stackId={chart.type === 'stackedBar' ? 'a' : undefined} radius={chart.type === 'stackedBar' ? 0 : [4, 4, 0, 0]} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
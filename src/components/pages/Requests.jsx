import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../state/store';
import { analysisRequestsApi } from '../../lib/api';
import { hydrateFullReport, downloadSavedReportPDF, tableFromChart } from '../../lib/reportPdf';
import { exportVisualReportPdf } from '../../lib/visualPdf';
import { ChartPanel } from './Visuals';
import { IconClose, IconSearch, IconReports, IconSparkle, IconDownload } from '../Icons';

const badgeClass = {
  pending: 'badge-pending',
  approved: 'badge-certified',
  rejected: 'badge-rejected',
};
const prClass = { Low: 'priority-low', Medium: 'priority-medium', High: 'priority-high', Critical: 'priority-critical' };

function Modal({ title, sub, wide, onClose, children }) {
  return createPortal(
    <div className="checkout-overlay" onClick={onClose}>
      <div className="checkout-modal" style={wide ? { maxWidth: 'min(940px, 94vw)' } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="checkout-header">
          <div className="checkout-title-wrap">
            <div className="checkout-title-stack">
              <div className="checkout-title">{title}</div>
              {sub && <div className="section-sub">{sub}</div>}
            </div>
          </div>
          <button type="button" className="checkout-close-btn" onClick={onClose} aria-label="Close">
            <IconClose stroke="currentColor" />
          </button>
        </div>
        <div className="checkout-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export default function Requests() {
  const { toast, refreshRoleData } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [tab, setTab] = useState('pending'); // pending | approved | rejected | all
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');

  const [decisionModal, setDecisionModal] = useState(null); // { item, status: 'approved'|'rejected' }
  const [noteInput, setNoteInput] = useState('');
  const [modalErr, setModalErr] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [reportPreview, setReportPreview] = useState(null); // { loading, kind: 'pdf'|'dashboard', report, item, error }
  const [exportingVisual, setExportingVisual] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { requests } = await analysisRequestsApi.queue();
      setItems(requests || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not load analysis approvals.');
      toast(err.message || 'Could not load analysis approvals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => ({
    pending: items.filter((r) => r.status === 'pending').length,
    approved: items.filter((r) => r.status === 'approved').length,
    rejected: items.filter((r) => r.status === 'rejected').length,
    all: items.length,
  }), [items]);

  const teamNames = useMemo(
    () => Array.from(new Set(items.map((r) => r.team).filter((t) => t && t !== '—'))).sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (tab !== 'all' && r.status !== tab) return false;
      if (teamFilter !== 'all' && r.team !== teamFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q)
        || (r.owner || '').toLowerCase().includes(q)
        || (r.team || '').toLowerCase().includes(q)
        || (r.targetColumn || '').toLowerCase().includes(q)
        || (r.modelName || r.requestedModel || '').toLowerCase().includes(q)
      );
    });
  }, [items, tab, teamFilter, search]);

  const openDecision = (item, status) => {
    setModalErr(null);
    setNoteInput(item.reviewNotes || '');
    setDecisionModal({ item, status });
  };

  const submitDecision = async (e) => {
    e.preventDefault();
    const { item, status } = decisionModal;
    const trimmed = noteInput.trim();
    if (status === 'rejected' && !trimmed) {
      setModalErr('A rejection reason is required.');
      return;
    }
    setBusyId(item.id);
    setModalErr(null);
    try {
      await analysisRequestsApi.decision(item.id, {
        status,
        note: trimmed || null,
        reason: status === 'rejected' ? trimmed : null,
      });
      toast(status === 'approved'
        ? `Approved analysis, Report & Visual Report for "${item.name}".`
        : `Rejected analysis for "${item.name}".`);
      setDecisionModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      setModalErr(err.message || 'Could not record decision.');
    } finally {
      setBusyId(null);
    }
  };

  const openReportPreview = async (item, kind) => {
    const reportId = kind === 'pdf' ? item.pdfReportId : item.visualReportId;
    setReportPreview({
      loading: Boolean(reportId),
      kind,
      item,
      title: kind === 'pdf' ? `PDF Report — ${item.name}` : `Visual Report — ${item.name}`,
      report: null,
      error: reportId ? null : `No saved ${kind === 'pdf' ? 'PDF Report' : 'Visual Report'} attached to this submission.`,
    });
    if (!reportId) return;
    try {
      const report = await hydrateFullReport({ id: reportId }, item);
      setReportPreview({
        loading: false,
        kind,
        item,
        title: report.title || `${item.name} — ${kind === 'pdf' ? 'Report' : 'Visual Report'}`,
        report,
        error: null,
      });
    } catch (err) {
      setReportPreview((prev) => ({ ...prev, loading: false, error: err.message || 'Could not load report.' }));
    }
  };

  const handleExportVisualPreviewPdf = async () => {
    const rep = reportPreview?.report;
    if (!rep) return;
    setExportingVisual(true);
    try {
      await exportVisualReportPdf({
        fileName: rep.datasetName || rep.title || reportPreview.item?.name || 'Visual Report',
        targetColumn: rep.targetColumn || reportPreview.item?.targetColumn,
        meta: rep.datasetMeta || (reportPreview.item?.trainedOnRows ? { total: reportPreview.item.trainedOnRows, numericColsCount: 0 } : null),
        view: rep,
      });
      toast('Visual PDF report downloaded.');
    } catch (err) {
      toast(err?.message || 'Could not generate visual PDF.');
    } finally {
      setExportingVisual(false);
    }
  };

  const saveNotes = async (item, priority, reviewNotes) => {
    setBusyId(item.id);
    try {
      await analysisRequestsApi.setNotes(item.id, { priority, reviewNotes });
      toast('Saved priority & notes.');
      await load();
    } catch (err) {
      toast(err.message || 'Could not save notes.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Analysis Approval</div>
        <div className="section-sub">Loading submitted analyses…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Analysis Approval</div>
        <div className="target-warn">{error}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Analysis Approval</div>
      <div className="section-sub" style={{ marginBottom: 14 }}>
        Review completed analyst runs, inspect the generated PDF Report and Visual Report, and approve or reject.
      </div>

      <div className="tabs">
        <button type="button" className={'tab-btn' + (tab === 'pending' ? ' active' : '')} onClick={() => setTab('pending')}>
          Pending ({counts.pending})
        </button>
        <button type="button" className={'tab-btn' + (tab === 'approved' ? ' active' : '')} onClick={() => setTab('approved')}>
          Approved ({counts.approved})
        </button>
        <button type="button" className={'tab-btn' + (tab === 'rejected' ? ' active' : '')} onClick={() => setTab('rejected')}>
          Rejected ({counts.rejected})
        </button>
        <button type="button" className={'tab-btn' + (tab === 'all' ? ' active' : '')} onClick={() => setTab('all')}>
          All ({counts.all})
        </button>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div className="table-toolbar" style={{ marginBottom: 0 }}>
          <div className="table-search">
            <IconSearch />
            <input placeholder="Search analyst, dataset, model, target…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select-box" style={{ width: 'auto' }} value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
            <option value="all">All Teams</option>
            {teamNames.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <p>No completed analyses waiting in this view.</p>
          </div>
        </div>
      ) : (
        filtered.map((r) => (
          <ApprovalRow
            key={r.id}
            r={r}
            busy={busyId === r.id}
            onPreviewReport={(kind) => openReportPreview(r, kind)}
            onDecide={openDecision}
            onSaveNotes={saveNotes}
          />
        ))
      )}

      {decisionModal && (
        <Modal
          title={decisionModal.status === 'approved' ? `Approve Analysis: ${decisionModal.item.name}` : `Reject Analysis: ${decisionModal.item.name}`}
          sub={decisionModal.status === 'approved'
            ? 'Approves both the completed PDF Report and Visual Report for this analysis.'
            : 'Provide a clear reason so the analyst knows what to update.'}
          onClose={() => setDecisionModal(null)}
        >
          <form className="checkout-form" onSubmit={submitDecision}>
            <div className="checkout-field">
              <label>{decisionModal.status === 'approved' ? 'Admin Note (optional)' : 'Rejection Reason (required)'}</label>
              <textarea
                className="checkout-input"
                rows={3}
                placeholder={decisionModal.status === 'approved' ? 'Verified metrics and visuals — approved for team reporting.' : 'Clarify target distribution or retrain with balanced features…'}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
            </div>
            {modalErr && <div className="target-warn">{modalErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDecisionModal(null)}>Cancel</button>
              <button
                type="submit"
                className={decisionModal.status === 'approved' ? 'btn btn-primary' : 'btn btn-danger'}
                disabled={busyId === decisionModal.item.id}
              >
                {busyId === decisionModal.item.id ? 'Saving…' : (decisionModal.status === 'approved' ? 'Confirm Approve' : 'Confirm Reject')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {reportPreview && (
        <Modal
          title={reportPreview.title}
          sub={reportPreview.kind === 'dashboard'
            ? `Visual Report & KPIs attached for approval · By ${reportPreview.item?.owner || reportPreview.report?.ownerName || 'Analyst'} (${reportPreview.item?.team || reportPreview.report?.teamName || 'Team'})`
            : `Generated Report & model metrics attached for approval · By ${reportPreview.item?.owner || reportPreview.report?.ownerName || 'Analyst'} (${reportPreview.item?.team || reportPreview.report?.teamName || 'Team'})`}
          wide
          onClose={() => setReportPreview(null)}
        >
          {reportPreview.loading ? (
            <div className="section-sub">Loading report…</div>
          ) : reportPreview.error ? (
            <div className="checkout-form">
              <div className="target-warn">{reportPreview.error}</div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setReportPreview(null)}>Close</button>
              </div>
            </div>
          ) : reportPreview.report ? (
            <div className="checkout-form" style={{ gap: 16 }}>
              {reportPreview.kind === 'pdf' ? (
                <>
                  <div className="visual-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))' }}>
                    <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                      <div className="perf-label" style={{ marginBottom: 6 }}>Dataset</div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{reportPreview.report.datasetName || reportPreview.item?.name || '—'}</div>
                    </div>
                    <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                      <div className="perf-label" style={{ marginBottom: 6 }}>Target Column</div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{reportPreview.report.targetColumn || reportPreview.item?.targetColumn || '—'}</div>
                    </div>
                    <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                      <div className="perf-label" style={{ marginBottom: 6 }}>Model Trained</div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{reportPreview.report.modelName || reportPreview.item?.modelName || '—'}</div>
                    </div>
                    <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                      <div className="perf-label" style={{ marginBottom: 6 }}>Result</div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--teal)' }}>{reportPreview.report.mainResult || reportPreview.item?.mainResult || '—'}</div>
                    </div>
                  </div>

                  {reportPreview.report.metrics && typeof reportPreview.report.metrics.accuracy === 'number' && (
                    <div className="grid grid-4" style={{ gap: 12 }}>
                      {[
                        { label: 'Accuracy', value: reportPreview.report.metrics.accuracy },
                        { label: 'Precision', value: reportPreview.report.metrics.precision || 0 },
                        { label: 'Recall', value: reportPreview.report.metrics.recall || 0 },
                        { label: 'F1 Score', value: reportPreview.report.metrics.f1 || 0 },
                      ].map((m) => {
                        const pct = Math.min(100, Math.max(0, Number((m.value * 100).toFixed(1))));
                        return (
                          <div className="card" style={{ padding: '14px 16px' }} key={m.label}>
                            <div className="perf-label" style={{ marginBottom: 4 }}>{m.label}</div>
                            <div className="perf-num" style={{ fontSize: 21 }}>{pct.toFixed(1)}%</div>
                            <div className="perf-track" style={{ marginTop: 8 }}>
                              <div className="perf-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {Array.isArray(reportPreview.report.narrative) && reportPreview.report.narrative.length > 0 && (
                    <div className="card" style={{ padding: 18 }}>
                      <div className="section-title" style={{ fontSize: 14, marginBottom: 10 }}>Summary</div>
                      {reportPreview.report.narrative.map((p, idx) => (
                        <p key={idx} style={{ fontSize: 13, color: 'var(--text-soft)', lineHeight: 1.65, marginBottom: idx === reportPreview.report.narrative.length - 1 ? 0 : 10 }}>{p}</p>
                      ))}
                    </div>
                  )}

                  {Array.isArray(reportPreview.report.kpis) && reportPreview.report.kpis.length > 0 && (
                    <div className="card" style={{ padding: 18 }}>
                      <div className="section-title" style={{ fontSize: 14, marginBottom: 12 }}>Key Figures</div>
                      <div className="visual-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                        {reportPreview.report.kpis.map((k) => (
                          <div className="card visual-kpi-card" style={{ padding: '12px 14px', background: 'var(--bg-sunk)' }} key={k.label}>
                            <div className="perf-label" style={{ marginBottom: 6 }}>{k.label}</div>
                            <div className="perf-num" style={{ fontSize: 20 }}>{k.value}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Array.isArray(reportPreview.report.charts) && reportPreview.report.charts.length > 0 && reportPreview.report.charts.map((chart, ci) => {
                    const t = tableFromChart(chart);
                    if (!t.columns?.length || !t.rows?.length) return null;
                    return (
                      <div className="card" style={{ padding: 18 }} key={ci}>
                        <div className="section-title" style={{ fontSize: 14, marginBottom: 6 }}>{t.title}</div>
                        {chart.explanation && (
                          <p style={{ fontSize: 12.5, color: 'var(--text-soft)', lineHeight: 1.55, marginBottom: 12 }}>{chart.explanation}</p>
                        )}
                        <div className="data-table-wrap" style={{ maxHeight: 220 }}>
                          <table className="data-table">
                            <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                            <tbody>
                              {t.rows.map((row, ri) => (
                                <tr key={ri}>{row.map((cell, ci2) => <td key={ci2}>{cell}</td>)}</tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}

                  {reportPreview.report.cleaningSummary && typeof reportPreview.report.cleaningSummary === 'object' && (
                    <div className="card" style={{ padding: 18 }}>
                      <div className="section-title" style={{ fontSize: 14, marginBottom: 10 }}>Cleaning Pipeline</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {Object.entries(reportPreview.report.cleaningSummary).map(([k, v]) => (
                          <span className="pill pill-emerald" key={k}>
                            {k[0].toUpperCase() + k.slice(1)}: {v === 'done' ? 'Done' : (typeof v === 'object' ? 'Done' : String(v))}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setReportPreview(null)}>Close</button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => downloadSavedReportPDF({ ...reportPreview.report, ownerName: reportPreview.item?.owner || reportPreview.report.ownerName, teamName: reportPreview.item?.team || reportPreview.report.teamName }, toast)}
                    >
                      <IconDownload stroke="currentColor" style={{ width: 14, height: 14 }} /> Download PDF
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {Array.isArray(reportPreview.report.kpis) && reportPreview.report.kpis.length > 0 && (
                    <div className="visual-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}>
                      {reportPreview.report.kpis.map((k) => {
                        const isRate = k.label.toLowerCase().includes('rate') && String(k.value).includes('%');
                        const pctVal = isRate ? Math.min(100, Math.max(0, parseFloat(k.value) || 0)) : null;
                        return (
                          <div className="card visual-kpi-card" style={{ padding: '14px 16px' }} key={k.label}>
                            <div className="perf-label" style={{ marginBottom: 6 }}>{k.label}</div>
                            <div className="perf-num" style={{ fontSize: 22 }}>{k.value}</div>
                            {pctVal !== null && (
                              <div className="perf-track" style={{ marginTop: 8 }}>
                                <div className="perf-fill" style={{ width: `${pctVal}%` }} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {Array.isArray(reportPreview.report.insights) && reportPreview.report.insights.length > 0 && (
                    <div className="card visual-insights-card" style={{ padding: 18 }}>
                      <div className="panel-head" style={{ marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div className="visual-insight-badge"><IconSparkle /></div>
                          <div>
                            <div className="section-title">Executive Findings</div>
                            <div className="section-sub">Key patterns extracted from the dataset</div>
                          </div>
                        </div>
                        <span className="pill pill-neutral">{reportPreview.report.insights.length} Insights</span>
                      </div>
                      <div className="visual-insights-grid">
                        {reportPreview.report.insights.map((line, i) => (
                          <div className="visual-insight-item" key={i}>
                            <span className="visual-insight-num">{String(i + 1).padStart(2, '0')}</span>
                            <p>{line}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
                    {(reportPreview.report.charts || []).map((chart, idx) => (
                      <div key={(chart.title || 'chart') + '-' + idx} style={{ minWidth: 0 }}>
                        <ChartPanel chart={chart} compact />
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setReportPreview(null)}>Close</button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={exportingVisual}
                      onClick={handleExportVisualPreviewPdf}
                    >
                      <IconDownload stroke="currentColor" style={{ width: 14, height: 14 }} />
                      {exportingVisual ? 'Building PDF…' : 'Export Visual PDF'}
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </Modal>
      )}
    </div>
  );
}

function ApprovalRow({ r, busy, onPreviewReport, onDecide, onSaveNotes }) {
  const [priority, setPriority] = useState(r.priority || 'Medium');
  const [notes, setNotes] = useState(r.reviewNotes || '');

  return (
    <div className="queue-item">
      <div className="queue-item-head">
        <div>
          <div className="queue-item-title">{r.name}</div>
          <div className="queue-item-sub">
            Analyst: {r.owner} · {r.team} · Submitted {r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : '—'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          <span className={'badge-status ' + (prClass[r.priority] || 'priority-low')}>{r.priority}</span>
          <span className={'badge-status ' + (badgeClass[r.status] || 'badge-pending')}>
            {r.status[0].toUpperCase() + r.status.slice(1)}
          </span>
        </div>
      </div>

      <div className="queue-meta-row">
        <div><b>{r.modelName || r.requestedModel || '—'}</b>Model Used</div>
        <div><b>{r.mainResult || '—'}</b>Main Result</div>
        <div><b>{r.targetColumn || '—'}</b>Target Column</div>
        <div><b>{r.trainedOnRows ? Number(r.trainedOnRows).toLocaleString() : '—'}</b>Trained Rows</div>
      </div>

      {r.purposeNote && (
        <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 10 }}>
          <b>Analyst Notes:</b> {r.purposeNote}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPreviewReport('pdf')}>
          <IconReports stroke="currentColor" style={{ width: 13, height: 13 }} /> Preview Report
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPreviewReport('dashboard')}>
          <IconSparkle stroke="currentColor" style={{ width: 13, height: 13 }} />
          Preview Visual Report{r.visualReport?.chartCount ? ` (${r.visualReport.chartCount})` : ''}
        </button>
      </div>

      {r.status === 'pending' ? (
        <>
          <div className="inline-form" style={{ marginBottom: 12 }}>
            <select className="select-box" style={{ width: 'auto' }} value={priority} onChange={(e) => setPriority(e.target.value)}>
              {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}
            </select>
            <input className="select-box" style={{ flex: 1, minWidth: 160 }} placeholder="Review notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onSaveNotes(r, priority, notes)}>
              Save Notes
            </button>
          </div>
          <div className="queue-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => onDecide(r, 'approved')}>Approve Report &amp; Visuals</button>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => onDecide(r, 'rejected')}>Reject</button>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 12.5, color: r.status === 'rejected' ? 'var(--rose)' : 'var(--emerald)' }}>
          {r.status === 'rejected' && <div>Rejection Reason: {r.rejectionReason || r.reviewNotes || '—'}</div>}
          {r.status === 'approved' && r.reviewNotes && <div>Admin Notes: {r.reviewNotes}</div>}
          {r.reviewedBy && (
            <div style={{ color: 'var(--text-faint)' }}>
              Reviewed by {r.reviewedBy}{r.reviewedAt ? ` on ${new Date(r.reviewedAt).toLocaleDateString()}` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

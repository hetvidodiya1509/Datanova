import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useApp } from '../../state/store';
import { analysisRequestsApi, reportsApi } from '../../lib/api';
import { currentStats } from '../../lib/dataUtils';
import { computeDashboard } from '../../lib/dashboardUtils';
import { tableFromChart, hydrateFullReport, downloadSavedReportPDF } from '../../lib/reportPdf';
import { useAi } from '../../lib/useAi';
import { IconEmptyBox, IconFile, IconCheck, IconLock, IconSearch, IconTrash, IconClose, IconDownload } from '../Icons';

function toCSV(data, columns) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = columns.map(esc).join(',');
  const rows = data.map((r) => columns.map((c) => esc(r[c])).join(','));
  return [header, ...rows].join('\n');
}

function buildNarrative(state, st, dashboard) {
  const paras = [];
  paras.push(
    `This report summarizes "${state.fileName}", a dataset containing ${st.rows.toLocaleString()} rows and ${st.cols} columns. ` +
    `During cleaning, ${st.missing.toLocaleString()} missing values (${st.missingPct.toFixed(1)}%) and ${st.duplicates.toLocaleString()} duplicate rows were identified` +
    (state.cleaningStatus.ready === 'done' ? ', and the dataset has been fully cleaned and prepared for analysis.' : '; cleaning is still in progress, so figures below may change once it finishes.')
  );
  if (dashboard.ok) {
    const rateKpi = dashboard.kpis.find((k) => k.label.includes('Rate'));
    paras.push(
      `Using "${dashboard.targetColumn}" as the outcome column, the overall ${String(dashboard.positiveClass).toLowerCase()} rate across the dataset is ${rateKpi ? rateKpi.value : '—'}, ` +
      `meaning the remaining rows fall into the "${dashboard.negativeClass}" category.`
    );
    if (dashboard.insights[1]) paras.push(dashboard.insights[1]);
    if (dashboard.insights[2]) paras.push(dashboard.insights[2]);
    if (dashboard.insights[3]) paras.push(dashboard.insights[3]);
  }
  if (state.bestModel) {
    const m = state.bestModel;
    paras.push(
      `A ${m.name} model was trained on ${state.trainedOnRows.toLocaleString()} rows to predict "${state.targetColumn}", achieving ${(m.metrics.accuracy * 100).toFixed(1)}% accuracy, ` +
      `${(m.metrics.precision * 100).toFixed(1)}% precision, ${(m.metrics.recall * 100).toFixed(1)}% recall, and an F1 score of ${(m.metrics.f1 * 100).toFixed(1)}%.`
    );
  }
  return paras;
}

function buildReportFacts(state, st, dashboard) {
  if (!st || !dashboard.ok) return null;
  const m = state.bestModel;
  return {
    fileName: state.fileName,
    rowsAfterCleaning: st.rows,
    columns: st.cols,
    missingValuesFoundBeforeCleaning: state.before.missing,
    duplicateRowsFoundBeforeCleaning: state.before.duplicates,
    cleaningComplete: state.cleaningStatus.ready === 'done',
    outcomeColumn: dashboard.targetColumn,
    positiveOutcome: String(dashboard.positiveClass),
    negativeOutcome: String(dashboard.negativeClass),
    keyFigures: dashboard.kpis,
    keyFindings: dashboard.insights,
    charts: dashboard.charts.map((c) => {
      const t = tableFromChart(c);
      return { title: t.title, columns: t.columns, rows: t.rows.slice(0, 12) };
    }),
    model: m ? {
      name: m.name,
      accuracyPercent: Number((m.metrics.accuracy * 100).toFixed(1)),
      precisionPercent: Number((m.metrics.precision * 100).toFixed(1)),
      recallPercent: Number((m.metrics.recall * 100).toFixed(1)),
      f1Percent: Number((m.metrics.f1 * 100).toFixed(1)),
      trainedOnRows: state.trainedOnRows,
      predictedColumn: state.targetColumn,
      mostInfluentialColumns: (m.importances || []).slice(0, 5).map((f) => ({ name: f.name, sharePercent: Number((f.value * 100).toFixed(1)) })),
    } : null,
  };
}

function Modal({ title, sub, wide, onClose, children }) {
  return createPortal(
    <div className="checkout-overlay" onClick={onClose}>
      <div className="checkout-modal" style={wide ? { maxWidth: 'min(900px, 94vw)' } : undefined} onClick={(e) => e.stopPropagation()}>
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

export default function Reports() {
  const { state, hasData, hasModel, toast, isReady, isFree, isSolo, refreshRoleData } = useApp();
  const isAdmin = state.role === 'admin';
  const isSoloAccount = !isAdmin && isSolo();

  const [archive, setArchive] = useState([]);
  const [archiveLoading, setArchiveLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const [viewReport, setViewReport] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [savingArchive, setSavingArchive] = useState(false);

  const loadArchive = async () => {
    setArchiveLoading(true);
    try {
      const { reports } = await reportsApi.list('pdf');
      setArchive(reports || []);
    } catch {
      // silent fallback to empty
    } finally {
      setArchiveLoading(false);
    }
  };

  useEffect(() => {
    loadArchive();
  }, [state.role, state.authUser?.id]);

  const userOptions = useMemo(
    () => Array.from(new Set(archive.map((r) => r.ownerName).filter(Boolean))).sort(),
    [archive]
  );
  const teamOptions = useMemo(
    () => Array.from(new Set(archive.map((r) => r.teamName).filter(Boolean))).sort(),
    [archive]
  );
  const modelOptions = useMemo(
    () => Array.from(new Set(archive.map((r) => r.modelName).filter(Boolean))).sort(),
    [archive]
  );

  const filteredArchive = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archive.filter((r) => {
      if (userFilter !== 'all' && r.ownerName !== userFilter) return false;
      if (teamFilter !== 'all' && r.teamName !== teamFilter) return false;
      if (modelFilter !== 'all' && r.modelName !== modelFilter) return false;
      if (dateFilter && r.createdAt && !new Date(r.createdAt).toISOString().startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        (r.title || '').toLowerCase().includes(q)
        || (r.datasetName || '').toLowerCase().includes(q)
        || (r.ownerName || '').toLowerCase().includes(q)
        || (r.teamName || '').toLowerCase().includes(q)
        || (r.modelName || '').toLowerCase().includes(q)
        || (r.mainResult || '').toLowerCase().includes(q)
      );
    });
  }, [archive, search, userFilter, teamFilter, modelFilter, dateFilter]);

  const openViewReport = async (rep) => {
    setViewReport({ ...rep, _loading: true });
    const full = await hydrateFullReport(rep);
    setViewReport(full);
  };
  const confirmDeleteReport = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await reportsApi.remove(deleteTarget.id);
      toast('Report deleted.');
      setDeleteTarget(null);
      await loadArchive();
      refreshRoleData();
    } catch (err) {
      toast(err.message || 'Could not delete report.');
    } finally {
      setBusyId(null);
    }
  };

  const reportData = state.preScaleData && state.preScaleData.length ? state.preScaleData : state.data;
  const reportColumns = state.preScaleColumns && state.preScaleColumns.length ? state.preScaleColumns : state.columns;

  const dashboard = useMemo(() => {
    if (isAdmin || !hasData() || !isReady() || !state.targetColumn) return { ok: false };
    return computeDashboard(reportData, reportColumns, state.dtypes, state.targetColumn);
  }, [isAdmin, reportData, reportColumns, state.dtypes, state.targetColumn, hasData, isReady]);

  const st = !isAdmin && hasData() ? currentStats(state.data, state.columns, state.dtypes) : null;
  const aiFacts = useMemo(
    () => (isAdmin ? null : buildReportFacts(state, st, dashboard)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, dashboard, state.fileName, state.bestModel, state.before, state.cleaningStatus, state.trainedOnRows, state.targetColumn]
  );
  const ai = useAi('report', aiFacts);
  const aiDone = ai.status === 'done' && ai.data && Array.isArray(ai.data.narrative) && ai.data.narrative.length > 0;
  const explanationFor = (chart, i) => (aiDone && ai.data.chartExplanations && ai.data.chartExplanations[i]) || chart.explanation;
  const narrative = !isAdmin && hasData() ? (aiDone ? ai.data.narrative : buildNarrative(state, st, dashboard)) : [];

  const saveReportRecord = async (quiet = false) => {
    if (!state.savedDatasetId) {
      if (!quiet) toast('Save the cleaned dataset first from Datasets → Cleaning to archive its report.');
      return;
    }
    setSavingArchive(true);
    try {
      const solo = isSolo();
      const chartsWithNotes = dashboard.ok
        ? dashboard.charts.map((c, i) => ({ ...c, explanation: explanationFor(c, i) }))
        : [];
      const approvalStatus = solo ? 'approved' : 'pending';

      const pdfRes = await reportsApi.save({
        type: 'pdf',
        datasetId: state.savedDatasetId,
        title: `${state.fileName} — Report`,
        datasetName: state.fileName,
        modelName: state.bestModel?.name || null,
        mainResult: state.bestModel
          ? `${(state.bestModel.metrics.accuracy * 100).toFixed(1)}% accuracy`
          : `${st?.rows?.toLocaleString() || 0} rows analyzed`,
        targetColumn: state.targetColumn || dashboard.targetColumn || null,
        kpis: dashboard.ok ? dashboard.kpis : [],
        charts: chartsWithNotes,
        narrative,
        metrics: state.bestModel ? { ...state.bestModel.metrics, trainedOnRows: state.trainedOnRows } : null,
        cleaningSummary: state.cleaningStatus,
        approvalStatus,
      });

      let visualReportId = null;
      if (dashboard.ok) {
        try {
          const visRes = await reportsApi.save({
            type: 'dashboard',
            datasetId: state.savedDatasetId,
            title: `${state.fileName} — Visual Dashboard`,
            datasetName: state.fileName,
            targetColumn: dashboard.targetColumn || state.targetColumn,
            kpis: dashboard.kpis,
            charts: dashboard.charts,
            insights: dashboard.insights,
            approvalStatus,
          });
          visualReportId = visRes.report?.id || null;
        } catch {
          // non-fatal
        }
      }

      if (!solo && state.datasetCertification.status === 'certified') {
        try {
          await analysisRequestsApi.create({
            datasetId: state.savedDatasetId,
            pdfReportId: pdfRes.report?.id || null,
            visualReportId,
            targetColumn: state.targetColumn || dashboard.targetColumn || null,
            modelName: state.bestModel?.name || null,
            mainResult: state.bestModel
              ? `${(state.bestModel.metrics.accuracy * 100).toFixed(1)}% accuracy`
              : `${st?.rows?.toLocaleString() || 0} rows analyzed`,
            metrics: state.bestModel?.metrics || null,
            trainedOnRows: state.trainedOnRows || 0,
          });
        } catch {
          // non-fatal
        }
      }

      await loadArchive();
      refreshRoleData();
      if (!quiet) {
        toast(!solo && state.datasetCertification.status === 'certified'
          ? 'Report & Visual Report saved and sent to Admin for approval.'
          : 'PDF report saved to archive.');
      }
    } catch (err) {
      if (!quiet) toast(err.message || 'Could not save report to archive.');
    } finally {
      setSavingArchive(false);
    }
  };

  const downloadCleanedCSV = () => {
    const csv = toCSV(state.data, state.columns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = (state.fileName || 'dataset').replace(/\.csv$/i, '') + '_cleaned.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('Cleaned dataset downloaded.');
  };

  const downloadModelJSON = () => {
    if (!state.bestModel) return;
    const modelPayload = {
      modelName: state.bestModel.name,
      trainedAt: new Date().toISOString(),
      targetColumn: state.targetColumn,
      trainedOnRows: state.trainedOnRows,
      metrics: state.bestModel.metrics,
      features: state.featureCols,
      classes: state.classes,
      importances: state.bestModel.importances,
    };
    const blob = new Blob([JSON.stringify(modelPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(state.fileName || 'dataset').replace(/\.csv$/i, '')}_${state.bestModel.name.toLowerCase().replace(/\s+/g, '_')}_model.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Trained model architecture & weights downloaded.');
  };

  const downloadPDF = async () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 48;
    const contentWidth = pageWidth - margin * 2;
    let y = 56;
    const TEAL = [15, 156, 143];
    const DARK = [30, 41, 59];
    const GRAY = [100, 116, 139];

    const ensureSpace = (needed) => {
      if (y + needed > doc.internal.pageSize.getHeight() - 60) {
        doc.addPage();
        y = 56;
      }
    };

    doc.setFillColor(...TEAL);
    doc.rect(0, 0, pageWidth, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(...DARK);
    doc.text('Datanova Report', margin, y);
    y += 22;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...GRAY);
    doc.text(`${state.fileName}  ·  Generated ${new Date().toLocaleString()}`, margin, y);
    y += 10;
    doc.setDrawColor(220, 220, 220);
    doc.line(margin, y, pageWidth - margin, y);
    y += 26;

    const sectionHeading = (text) => {
      ensureSpace(30);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(...TEAL);
      doc.text(text, margin, y);
      y += 18;
    };

    const paragraph = (text) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(...DARK);
      const lines = doc.splitTextToSize(text, contentWidth);
      ensureSpace(lines.length * 14 + 10);
      doc.text(lines, margin, y);
      y += lines.length * 14 + 12;
    };

    sectionHeading('Summary');
    narrative.forEach(paragraph);

    if (dashboard.ok) {
      ensureSpace(40);
      sectionHeading('Key Figures');
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [dashboard.kpis.map((k) => k.label)],
        body: [dashboard.kpis.map((k) => k.value)],
        theme: 'grid',
        styles: { fontSize: 9.5, halign: 'center', cellPadding: 6 },
        headStyles: { fillColor: TEAL, textColor: 255, fontStyle: 'bold' },
      });
      y = doc.lastAutoTable.finalY + 24;

      dashboard.charts.forEach((chart, ci) => {
        const t = tableFromChart(chart);
        ensureSpace(50);
        sectionHeading(t.title);
        const ex = explanationFor(chart, ci);
        if (ex) paragraph(ex);
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [t.columns],
          body: t.rows,
          theme: 'striped',
          styles: { fontSize: 9, cellPadding: 5 },
          headStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [245, 247, 250] },
        });
        y = doc.lastAutoTable.finalY + 24;
      });
    }

    ensureSpace(80);
    sectionHeading('Cleaning Pipeline');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Step', 'Status']],
      body: Object.entries(state.cleaningStatus).map(([k, v]) => [k[0].toUpperCase() + k.slice(1), v === 'done' ? 'Done' : 'Pending']),
      theme: 'plain',
      styles: { fontSize: 9.5, cellPadding: 5 },
      headStyles: { fillColor: [230, 230, 230], textColor: DARK, fontStyle: 'bold' },
    });

    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...GRAY);
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, doc.internal.pageSize.getHeight() - 24, { align: 'right' });
      doc.text(aiDone ? 'Generated by Datanova · narrative written with Gemini AI from dataset statistics' : 'Generated by Datanova', margin, doc.internal.pageSize.getHeight() - 24);
    }

    doc.save((state.fileName || 'dataset').replace(/\.csv$/i, '') + '_report.pdf');
    toast('PDF report downloaded.');
    if (state.savedDatasetId && !state.savedDatasetReadOnly) {
      saveReportRecord(true);
    }
  };

  const renderArchiveSection = () => (
    <div style={{ marginTop: !isAdmin && hasData() ? 24 : 0 }}>
      <div className="panel-head" style={{ marginBottom: 12 }}>
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>
            {isAdmin ? 'Saved PDF Reports Archive' : (isSoloAccount ? 'Saved PDF Reports' : 'Saved & Team PDF Reports')}
          </div>
          <div className="section-sub">
            {isAdmin
              ? 'Read-only organization archive of analyst PDF reports. View summaries, download PDFs, or remove outdated records.'
              : (isSoloAccount
                ? 'PDF reports archived from your analyses.'
                : 'PDF reports you archived or shared within your team.')}
          </div>
        </div>
        <span className="pill pill-neutral">{filteredArchive.length} Report{filteredArchive.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div className="table-toolbar" style={{ marginBottom: 0 }}>
          <div className="table-search">
            <IconSearch />
            <input
              placeholder={isSoloAccount ? 'Search title, dataset, model…' : 'Search title, dataset, user, model…'}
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
          {modelOptions.length > 0 && (
            <select className="select-box" style={{ width: 'auto' }} value={modelFilter} onChange={(e) => setModelFilter(e.target.value)}>
              <option value="all">All Models</option>
              {modelOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          )}
          <input
            type="date"
            className="select-box"
            style={{ width: 'auto' }}
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            title="Filter by creation date"
          />
        </div>
      </div>

      {archiveLoading ? (
        <div className="card" style={{ padding: 20 }}>
          <div className="section-sub">Loading saved reports…</div>
        </div>
      ) : filteredArchive.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <IconEmptyBox />
            <h3>No saved PDF reports</h3>
            <p>{isAdmin ? 'Reports saved by analysts after training or PDF export will appear here.' : 'Export a PDF or save a report from your cleaned dataset to keep it in the archive.'}</p>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title / Dataset</th>
                  {!isSoloAccount && <th>Created By</th>}
                  {!isSoloAccount && <th>Team</th>}
                  <th>Model</th>
                  <th>Main Result</th>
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
                        <div style={{ fontWeight: 700 }}>{rep.title || rep.datasetName || 'Report'}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>
                          {rep.datasetName || '—'}
                          {!isAdmin && !isSoloAccount && rep.isOwner === false && ' · Team (Read-only)'}
                        </div>
                        {!isSoloAccount && rep.reviewNote && (
                          <div style={{ fontSize: 11.5, color: appStatus === 'rejected' ? 'var(--rose)' : 'var(--emerald)' }}>
                            Note: {rep.reviewNote}
                          </div>
                        )}
                      </td>
                      {!isSoloAccount && <td>{rep.ownerName || '—'}</td>}
                      {!isSoloAccount && <td>{rep.teamName || 'Solo'}</td>}
                      <td>{rep.modelName || '—'}</td>
                      <td><span className="pill pill-emerald">{rep.mainResult || 'Saved'}</span></td>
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
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openViewReport(rep)}>
                            View
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadSavedReportPDF(rep, toast)}>
                            <IconDownload stroke="currentColor" style={{ width: 13, height: 13 }} /> PDF
                          </button>
                          {canDelete && (
                            <button type="button" className="btn btn-danger btn-sm" title="Delete saved report" onClick={() => setDeleteTarget(rep)}>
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

  return (
    <div>
      {!isAdmin && !hasData() && archive.length === 0 && !archiveLoading && (
        <div className="card">
          <div className="empty-state">
            <IconEmptyBox /><h3>No reports yet</h3><p>Upload and clean a dataset to generate and archive a report here.</p>
          </div>
        </div>
      )}

      {!isAdmin && hasData() && (
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>Reports</div>
          <div className="section-sub" style={{ marginBottom: 16 }}>A readable summary of what Datanova found in your dataset.</div>

          <div className="grid grid-2">
            <div className="card" style={{ padding: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div className="upfile-icon"><IconFile /></div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{state.fileName}</div>
                  <div className="section-sub">{st.rows.toLocaleString()} rows · {st.cols} columns</div>
                </div>
              </div>
              <div className="clean-detail-row"><span>Missing values</span><b>{st.missing.toLocaleString()}</b></div>
              <div className="clean-detail-row"><span>Duplicate rows</span><b>{st.duplicates.toLocaleString()}</b></div>
              <div className="clean-detail-row"><span>Certification</span><b style={{ textTransform: 'capitalize' }}>{state.datasetCertification.status}</b></div>
              {hasModel() && <div className="clean-detail-row"><span>Best model</span><b>{state.bestModel.name} ({(state.bestModel.metrics.accuracy * 100).toFixed(1)}%)</b></div>}
              <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={downloadPDF}><IconCheck stroke="currentColor" style={{ width: 15, height: 15 }} />Download PDF Report</button>
                {!state.savedDatasetReadOnly && (
                  <button className="btn btn-secondary" disabled={savingArchive} onClick={() => saveReportRecord(false)}>
                    {savingArchive
                      ? 'Saving…'
                      : (!isSolo() && state.datasetCertification.status === 'certified'
                        ? 'Save & Send for Approval'
                        : 'Save to Archive')}
                  </button>
                )}
                <button className="btn btn-secondary" onClick={downloadCleanedCSV}>Download Cleaned CSV</button>
                {hasModel() && (
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      if (isFree()) {
                        toast('Model download (.json) is a Pro feature. Upgrade to export trained weights & architecture.');
                        return;
                      }
                      downloadModelJSON();
                    }}
                  >
                    {isFree() && <IconLock style={{ width: 13, height: 13, marginRight: 4 }} />}
                    Download Model (.json) {isFree() && '(Pro)'}
                  </button>
                )}
              </div>
            </div>

            <div className="card" style={{ padding: 22 }}>
              <div className="section-title" style={{ marginBottom: 10 }}>Cleaning Pipeline</div>
              {Object.entries(state.cleaningStatus).map(([k, v]) => (
                <div className="clean-detail-row" key={k}>
                  <span style={{ textTransform: 'capitalize' }}>{k}</span>
                  <span className={'pill ' + (v === 'done' ? 'pill-emerald' : 'pill-neutral')}>{v === 'done' ? 'Done' : 'Pending'}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card explain-card" style={{ marginTop: 20 }}>
            <div className="section-title" style={{ marginBottom: 12 }}>
              Summary
              {aiDone && <span className="pill pill-neutral" style={{ marginLeft: 10, fontSize: 11 }}>Written with Gemini</span>}
              {ai.status === 'loading' && <span className="section-sub" style={{ marginLeft: 10 }}>Asking Gemini…</span>}
            </div>
            {narrative.map((p, i) => (
              <p key={i} style={{ fontSize: 13.5, color: 'var(--text-soft)', lineHeight: 1.75, marginBottom: 12 }}>{p}</p>
            ))}
          </div>

          {dashboard.ok ? (
            <>
              <div className="card" style={{ padding: 22, marginTop: 20 }}>
                <div className="section-title" style={{ marginBottom: 14 }}>Key Figures</div>
                <div className="grid grid-4">
                  {dashboard.kpis.map((k) => (
                    <div className="clean-detail-row" key={k.label} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                      <span style={{ fontSize: 11.5 }}>{k.label}</span>
                      <b style={{ fontSize: 18 }}>{k.value}</b>
                    </div>
                  ))}
                </div>
              </div>

              {dashboard.charts.map((chart, i) => {
                const t = tableFromChart(chart);
                return (
                  <div className="card" style={{ padding: 22, marginTop: 20 }} key={i}>
                    <div className="section-title" style={{ fontSize: 15, marginBottom: 8 }}>{t.title}</div>
                    {explanationFor(chart, i) && (
                      <p style={{ fontSize: 13, color: 'var(--text-soft)', lineHeight: 1.7, marginBottom: 14 }}>{explanationFor(chart, i)}</p>
                    )}
                    <div className="data-table-wrap">
                      <table className="data-table">
                        <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                        <tbody>
                          {t.rows.map((row, ri) => (
                            <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            !(state.targetColumn && isReady()) && (
              <div className="card" style={{ padding: 22, marginTop: 20 }}>
                <div className="section-sub">Pick a target column with exactly 2 outcome values (Datasets → Overview) to unlock the full figures and breakdown tables here.</div>
              </div>
            )
          )}
        </div>
      )}

      {(isAdmin || hasData() || archive.length > 0 || archiveLoading) && renderArchiveSection()}

      {viewReport && (
        <Modal
          title={viewReport.title || viewReport.datasetName || 'Saved Report'}
          sub={isSoloAccount
            ? `Saved ${new Date(viewReport.createdAt).toLocaleString()}`
            : `Created by ${viewReport.ownerName || '—'} · ${viewReport.teamName || 'Solo'} · ${new Date(viewReport.createdAt).toLocaleString()}`}
          wide
          onClose={() => setViewReport(null)}
        >
          <div className="checkout-form" style={{ gap: 16 }}>
            <div className="visual-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                <div className="perf-label" style={{ marginBottom: 6 }}>Dataset</div>
                <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{viewReport.datasetName || '—'}</div>
              </div>
              <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                <div className="perf-label" style={{ marginBottom: 6 }}>Target</div>
                <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{viewReport.targetColumn || '—'}</div>
              </div>
              <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                <div className="perf-label" style={{ marginBottom: 6 }}>Model</div>
                <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{viewReport.modelName || '—'}</div>
              </div>
              <div className="card visual-kpi-card" style={{ padding: '14px 16px' }}>
                <div className="perf-label" style={{ marginBottom: 6 }}>Result</div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--teal)' }}>{viewReport.mainResult || '—'}</div>
              </div>
            </div>
            {viewReport.metrics && typeof viewReport.metrics.accuracy === 'number' && (
              <div className="grid grid-4" style={{ gap: 12 }}>
                {[
                  { label: 'Accuracy', value: viewReport.metrics.accuracy },
                  { label: 'Precision', value: viewReport.metrics.precision || 0 },
                  { label: 'Recall', value: viewReport.metrics.recall || 0 },
                  { label: 'F1 Score', value: viewReport.metrics.f1 || 0 },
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
            {Array.isArray(viewReport.narrative) && viewReport.narrative.length > 0 && (
              <div className="card" style={{ padding: 18 }}>
                <div className="section-title" style={{ fontSize: 14, marginBottom: 10 }}>Summary</div>
                {viewReport.narrative.map((p, idx) => (
                  <p key={idx} style={{ fontSize: 13, color: 'var(--text-soft)', lineHeight: 1.65, marginBottom: idx === viewReport.narrative.length - 1 ? 0 : 10 }}>{p}</p>
                ))}
              </div>
            )}
            {Array.isArray(viewReport.kpis) && viewReport.kpis.length > 0 && (
              <div className="card" style={{ padding: 18 }}>
                <div className="section-title" style={{ fontSize: 14, marginBottom: 12 }}>Key Figures</div>
                <div className="visual-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                  {viewReport.kpis.map((k) => (
                    <div className="card visual-kpi-card" style={{ padding: '12px 14px', background: 'var(--bg-sunk)' }} key={k.label}>
                      <div className="perf-label" style={{ marginBottom: 6 }}>{k.label}</div>
                      <div className="perf-num" style={{ fontSize: 20 }}>{k.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {Array.isArray(viewReport.charts) && viewReport.charts.length > 0 && viewReport.charts.map((chart, ci) => {
              const t = tableFromChart(chart);
              if (!t.columns?.length || !t.rows?.length) return null;
              return (
                <div className="card" style={{ padding: 14 }} key={ci}>
                  <div className="section-title" style={{ fontSize: 13.5, marginBottom: 6 }}>{t.title}</div>
                  {chart.explanation && (
                    <p style={{ fontSize: 12, color: 'var(--text-soft)', lineHeight: 1.55, marginBottom: 10 }}>{chart.explanation}</p>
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
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setViewReport(null)}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => downloadSavedReportPDF(viewReport, toast)}>
                <IconDownload stroke="currentColor" style={{ width: 14, height: 14 }} /> Download PDF
              </button>
            </div>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title="Delete Saved Report?"
          sub={`Remove "${deleteTarget.title || deleteTarget.datasetName}" from the archive?`}
          onClose={() => setDeleteTarget(null)}
        >
          <div className="checkout-form">
            <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
              This permanently removes the saved report entry from the archive. Underlying datasets remain untouched.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={busyId === deleteTarget.id} onClick={confirmDeleteReport}>
                {busyId === deleteTarget.id ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

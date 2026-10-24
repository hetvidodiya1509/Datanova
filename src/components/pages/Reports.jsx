import { useMemo } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useApp } from '../../state/store';
import { currentStats } from '../../lib/dataUtils';
import { computeDashboard } from '../../lib/dashboardUtils';
import { useAi } from '../../lib/useAi';
import { IconEmptyBox, IconFile, IconCheck, IconLock } from '../Icons';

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

function tableFromChart(chart) {
  if (chart.type === 'table') return { title: chart.title, columns: chart.columns, rows: chart.rows };
  const columns = [chart.xKey, ...chart.yKeys];
  const rows = chart.data.map((d) => columns.map((c) => d[c]));
  return { title: chart.title, columns, rows };
}

// Builds the actual explanatory prose — same paragraphs are used both on the
// page and in the PDF, so the two never drift out of sync.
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

// What gets sent to Gemini: aggregates only (counts, rates, bin tables,
// model metrics). No raw rows ever leave the browser.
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

export default function Reports() {
  const { state, hasData, hasModel, toast, isReady, isFree } = useApp();

  // Uses the pre-scaling snapshot (real units) rather than state.data
  // (which is z-scored after the Scaling cleaning step) — falls back to
  // state.data/state.columns if no snapshot exists yet (e.g. dataset saved
  // before this fix, or cleaning hasn't reached the encoding step).
  const reportData = state.preScaleData && state.preScaleData.length ? state.preScaleData : state.data;
  const reportColumns = state.preScaleColumns && state.preScaleColumns.length ? state.preScaleColumns : state.columns;

  const dashboard = useMemo(() => {
    if (!hasData() || !isReady() || !state.targetColumn) return { ok: false };
    return computeDashboard(reportData, reportColumns, state.dtypes, state.targetColumn);
  }, [reportData, reportColumns, state.dtypes, state.targetColumn, hasData, isReady]);

  const st = hasData() ? currentStats(state.data, state.columns, state.dtypes) : null;
  const aiFacts = useMemo(
    () => buildReportFacts(state, st, dashboard),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dashboard, state.fileName, state.bestModel, state.before, state.cleaningStatus, state.trainedOnRows, state.targetColumn]
  );
  const ai = useAi('report', aiFacts);
  const aiDone = ai.status === 'done' && ai.data && Array.isArray(ai.data.narrative) && ai.data.narrative.length > 0;
  // Per-chart explanation: Gemini's if it returned one for this index, otherwise the built-in one.
  const explanationFor = (chart, i) => (aiDone && ai.data.chartExplanations && ai.data.chartExplanations[i]) || chart.explanation;

  if (!hasData()) {
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox /><h3>No reports yet</h3><p>Upload and clean a dataset to generate a report here.</p>
      </div></div>
    );
  }

  const narrative = aiDone ? ai.data.narrative : buildNarrative(state, st, dashboard);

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

  const downloadPDF = () => {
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

    // Title block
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

    // Summary narrative
    sectionHeading('Summary');
    narrative.forEach(paragraph);

    // KPI strip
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

      // Detailed breakdown tables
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

    // Cleaning pipeline status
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

    // Footer page numbers
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...GRAY);
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, doc.internal.pageSize.getHeight() - 24, { align: 'right' });
      doc.text(aiDone ? 'Generated by Datanova \u00b7 narrative written with Gemini AI from dataset statistics' : 'Generated by Datanova', margin, doc.internal.pageSize.getHeight() - 24);
    }

    doc.save((state.fileName || 'dataset').replace(/\.csv$/i, '') + '_report.pdf');
    toast('PDF report downloaded.');
  };

  return (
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
            <button className="btn btn-primary" onClick={downloadPDF}><IconCheck style={{ width: 15, height: 15 }} />Download PDF Report</button>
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
  );
}

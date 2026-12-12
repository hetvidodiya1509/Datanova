import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { datasetsApi, reportsApi } from './api';
import { currentStats } from './dataUtils';
import { computeDashboard } from './dashboardUtils';

export function tableFromChart(chart) {
  if (chart.type === 'table') return { title: chart.title, columns: chart.columns, rows: chart.rows };
  const columns = [chart.xKey, ...(chart.yKeys || [])];
  const rows = (chart.data || []).map((d) => columns.map((c) => d[c]));
  return { title: chart.title, columns, rows };
}

export async function hydrateFullReport(repSummary, fallbackMeta = null) {
  let rep = repSummary;
  if (repSummary?.id) {
    try {
      const res = await reportsApi.get(repSummary.id);
      if (res?.report) rep = res.report;
    } catch {
      // keep summary if already populated
    }
  }

  const missingContent =
    (!Array.isArray(rep.charts) || rep.charts.length === 0)
    || (!Array.isArray(rep.kpis) || rep.kpis.length === 0)
    || (!Array.isArray(rep.narrative) || rep.narrative.length === 0);

  const datasetId = rep.datasetId || fallbackMeta?.datasetId;
  if (missingContent && datasetId) {
    try {
      const { dataset: ds } = await datasetsApi.get(datasetId);
      if (ds) {
        const rows = Array.isArray(ds.preScaleData) && ds.preScaleData.length ? ds.preScaleData : (ds.data || []);
        const cols = Array.isArray(ds.preScaleColumns) && ds.preScaleColumns.length ? ds.preScaleColumns : (ds.columns || []);
        const target = rep.targetColumn || fallbackMeta?.targetColumn || ds.targetColumn;
        const dash = computeDashboard(rows, cols, ds.dtypes || {}, target);
        const st = currentStats(ds.data || rows, ds.columns || cols, ds.dtypes || {});
        const resolvedModel = rep.modelName || fallbackMeta?.modelName || null;
        const resolvedMetrics = rep.metrics || fallbackMeta?.metrics || null;
        const builtNarrative = [
          `This report summarizes "${ds.fileName}", containing ${rows.length.toLocaleString()} rows and ${cols.length} columns.`,
          ...(dash.ok && Array.isArray(dash.insights) ? dash.insights : []),
          ...(resolvedModel && resolvedMetrics && typeof resolvedMetrics.accuracy === 'number'
            ? [`A ${resolvedModel} model achieved ${(resolvedMetrics.accuracy * 100).toFixed(1)}% accuracy, ${((resolvedMetrics.precision || 0) * 100).toFixed(1)}% precision, ${((resolvedMetrics.recall || 0) * 100).toFixed(1)}% recall, and an F1 score of ${((resolvedMetrics.f1 || 0) * 100).toFixed(1)}%.`]
            : []),
        ];
        rep = {
          ...rep,
          datasetName: rep.datasetName || ds.fileName,
          targetColumn: target,
          modelName: resolvedModel,
          mainResult: rep.mainResult || fallbackMeta?.mainResult || null,
          metrics: resolvedMetrics,
          ownerName: rep.ownerName || fallbackMeta?.owner || ds.ownerName,
          teamName: rep.teamName || fallbackMeta?.team,
          kpis: (Array.isArray(rep.kpis) && rep.kpis.length) ? rep.kpis : (dash.ok ? dash.kpis : []),
          charts: (Array.isArray(rep.charts) && rep.charts.length) ? rep.charts : (dash.ok ? dash.charts : []),
          insights: (Array.isArray(rep.insights) && rep.insights.length) ? rep.insights : (dash.ok ? dash.insights : []),
          narrative: (Array.isArray(rep.narrative) && rep.narrative.length) ? rep.narrative : builtNarrative,
          cleaningSummary: rep.cleaningSummary || ds.cleaningStatus || st?.cleaningStatus || null,
          datasetMeta: rep.datasetMeta || { total: rows.length, numericColsCount: dash.ok ? dash.numericColsCount : 0 },
        };
      }
    } catch {
      // ignore dataset hydration failure
    }
  }
  return rep;
}

export async function downloadSavedReportPDF(repInput, toast) {
  const rep = await hydrateFullReport(repInput);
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
  doc.text(
    `${rep.datasetName || rep.title || 'Dataset'}  ·  By ${rep.ownerName || 'Analyst'} (${rep.teamName || 'Solo'})  ·  ${new Date(rep.createdAt || Date.now()).toLocaleString()}`,
    margin,
    y
  );
  y += 10;
  doc.setDrawColor(220, 220, 220);
  doc.line(margin, y, pageWidth - margin, y);
  y += 26;

  const heading = (txt) => {
    ensureSpace(30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...TEAL);
    doc.text(txt, margin, y);
    y += 18;
  };
  const para = (txt) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...DARK);
    const lines = doc.splitTextToSize(String(txt), contentWidth);
    ensureSpace(lines.length * 14 + 10);
    doc.text(lines, margin, y);
    y += lines.length * 14 + 12;
  };

  if (Array.isArray(rep.narrative) && rep.narrative.length > 0) {
    heading('Summary');
    rep.narrative.forEach(para);
  }

  if (rep.modelName || rep.mainResult || (rep.metrics && typeof rep.metrics.accuracy === 'number')) {
    heading('Model Performance');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Model', 'Target Column', 'Result', 'Accuracy', 'Precision', 'Recall', 'F1 Score']],
      body: [[
        rep.modelName || '—',
        rep.targetColumn || '—',
        rep.mainResult || '—',
        rep.metrics?.accuracy !== undefined ? `${(rep.metrics.accuracy * 100).toFixed(1)}%` : '—',
        rep.metrics?.precision !== undefined ? `${(rep.metrics.precision * 100).toFixed(1)}%` : '—',
        rep.metrics?.recall !== undefined ? `${(rep.metrics.recall * 100).toFixed(1)}%` : '—',
        rep.metrics?.f1 !== undefined ? `${(rep.metrics.f1 * 100).toFixed(1)}%` : '—',
      ]],
      theme: 'grid',
      styles: { fontSize: 9, halign: 'center', cellPadding: 5 },
      headStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold' },
    });
    y = doc.lastAutoTable.finalY + 24;
  }

  if (Array.isArray(rep.kpis) && rep.kpis.length > 0) {
    ensureSpace(40);
    heading('Key Figures');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [rep.kpis.map((k) => k.label)],
      body: [rep.kpis.map((k) => k.value)],
      theme: 'grid',
      styles: { fontSize: 9.5, halign: 'center', cellPadding: 6 },
      headStyles: { fillColor: TEAL, textColor: 255, fontStyle: 'bold' },
    });
    y = doc.lastAutoTable.finalY + 24;
  }

  if (Array.isArray(rep.charts) && rep.charts.length > 0) {
    rep.charts.forEach((chart) => {
      const t = tableFromChart(chart);
      if (!t.columns?.length || !t.rows?.length) return;
      ensureSpace(50);
      heading(t.title);
      if (chart.explanation) para(chart.explanation);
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

  if (rep.cleaningSummary && typeof rep.cleaningSummary === 'object') {
    const steps = Object.entries(rep.cleaningSummary).map(([k, v]) => [
      k[0].toUpperCase() + k.slice(1),
      v === 'done' ? 'Done' : (typeof v === 'object' ? 'Done' : String(v)),
    ]);
    if (steps.length > 0) {
      ensureSpace(80);
      heading('Cleaning Pipeline');
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Step', 'Status']],
        body: steps,
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 5 },
        headStyles: { fillColor: TEAL, textColor: 255, fontStyle: 'bold' },
      });
    }
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...GRAY);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, doc.internal.pageSize.getHeight() - 24, { align: 'right' });
    doc.text('Generated by Datanova', margin, doc.internal.pageSize.getHeight() - 24);
  }

  const safeName = (rep.datasetName || rep.title || 'dataset').replace(/\.csv$/i, '').replace(/[^a-z0-9_-]+/gi, '_');
  doc.save(`${safeName}_report.pdf`);
  toast?.('PDF report downloaded.');
}

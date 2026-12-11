import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const PALETTE = [
  [15, 156, 143],   // teal #0F9C8F
  [34, 211, 238],   // cyan #22D3EE
  [240, 163, 78],   // amber #F0A34E
  [193, 59, 78],    // rose #C13B4E
];

const DARK_TEAL = [11, 75, 71];
const TEAL = [15, 156, 143];
const CYAN = [34, 211, 238];
const CYAN_DARK = [8, 145, 178];
const DARK = [15, 23, 42];
const SLATE = [71, 85, 105];
const MUTED = [100, 116, 139];
const GRID = [226, 232, 240];
const BORDER = [214, 226, 223];
const SOFT_BG = [244, 249, 248];

const TYPE_LABELS = {
  donut: 'DONUT SPLIT',
  bar: 'DISTRIBUTION',
  hbar: 'SIGNAL RANK',
  area: 'TREND AREA',
  line: 'RATE TREND',
  stackedBar: 'STACKED MIX',
  table: 'DATA TABLE',
};

function niceCeiling(maxVal) {
  if (!maxVal || maxVal <= 0) return 10;
  const pow = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const frac = maxVal / pow;
  if (frac <= 1) return pow;
  if (frac <= 2) return 2 * pow;
  if (frac <= 5) return 5 * pow;
  return 10 * pow;
}

function compactBinLabel(raw) {
  const s = String(raw || '');
  const parts = s.split(/\s+to\s+/i);
  if (parts.length === 2) {
    return [parts[0] + '–', parts[1]];
  }
  return [s.length > 10 ? s.slice(0, 9) + '…' : s];
}

function drawDonutSector(doc, cx, cy, outerR, innerR, startAngle, endAngle, rgb) {
  const span = endAngle - startAngle;
  if (span <= 0.001) return;
  const steps = Math.max(24, Math.ceil(span * 36));
  const pts = [];

  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (span * i) / steps;
    pts.push([cx + outerR * Math.cos(a), cy + outerR * Math.sin(a)]);
  }
  for (let i = steps; i >= 0; i--) {
    const a = startAngle + (span * i) / steps;
    pts.push([cx + innerR * Math.cos(a), cy + innerR * Math.sin(a)]);
  }

  const deltas = [];
  for (let i = 1; i < pts.length; i++) {
    deltas.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
  }

  doc.setFillColor(...rgb);
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(1.5);
  doc.lines(deltas, pts[0][0], pts[0][1], [1, 1], 'FD', true);
}

function drawDonutChart(doc, chart, x, y, w, h) {
  const rows = chart.data || [];
  const yKey = (chart.yKeys && chart.yKeys[0]) || 'count';
  const total = rows.reduce((acc, d) => acc + (Number(d[yKey]) || 0), 0);

  // Place donut cleanly on left-center, legend rows cleanly on right
  const cx = x + Math.min(w * 0.36, 78);
  const cy = y + h * 0.5;
  const outerR = Math.min(h * 0.42, w * 0.25, 56);
  const innerR = outerR * 0.58;

  if (total <= 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('No data to display', x + w / 2, cy, { align: 'center' });
    return;
  }

  let angle = -Math.PI / 2;
  rows.forEach((d, idx) => {
    const val = Number(d[yKey]) || 0;
    const sweep = (val / total) * Math.PI * 2;
    const rgb = PALETTE[idx % PALETTE.length];
    if (sweep >= Math.PI * 2 - 0.001) {
      // Full circle fallback: draw two halves
      drawDonutSector(doc, cx, cy, outerR, innerR, angle, angle + Math.PI, rgb);
      drawDonutSector(doc, cx, cy, outerR, innerR, angle + Math.PI, angle + Math.PI * 2, rgb);
    } else {
      drawDonutSector(doc, cx, cy, outerR, innerR, angle, angle + sweep, rgb);
    }
    angle += sweep;
  });

  // Center readout inside ring
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...DARK);
  doc.text(total.toLocaleString(), cx, cy + 1, { align: 'center' });
  doc.setFontSize(6);
  doc.setTextColor(...MUTED);
  doc.text('TOTAL ROWS', cx, cy + 10, { align: 'center' });

  // Vertical stacked legend on the right side of the donut
  const legX = cx + outerR + 18;
  const legMaxW = Math.max(60, x + w - legX - 4);
  const blockH = rows.length * 32;
  let ly = cy - blockH / 2 + 10;

  rows.forEach((d, idx) => {
    const val = Number(d[yKey]) || 0;
    const pct = d.pct !== undefined ? d.pct : Number(((val / total) * 100).toFixed(1));
    const rgb = PALETTE[idx % PALETTE.length];

    doc.setFillColor(...rgb);
    doc.circle(legX + 4, ly - 3, 3.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...DARK);
    const name = doc.splitTextToSize(String(d[chart.xKey]), legMaxW - 14)[0];
    doc.text(name, legX + 12, ly);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE);
    doc.text(`${val.toLocaleString()} rows (${pct}%)`, legX + 12, ly + 11);

    ly += 32;
  });
}

function drawBarOrStacked(doc, chart, x, y, w, h) {
  const rows = chart.data || [];
  const yKeys = chart.yKeys || [];
  const isStacked = chart.type === 'stackedBar';
  if (rows.length === 0 || yKeys.length === 0) return;

  const legendH = isStacked ? 16 : 0;
  const padL = 28;
  const padR = 8;
  const padT = 12 + legendH;
  const padB = isStacked ? 24 : 18;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  if (isStacked) {
    let lx = x + w - 4;
    for (let k = yKeys.length - 1; k >= 0; k--) {
      const label = String(yKeys[k]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      const tw = doc.getTextWidth(label);
      lx -= tw;
      doc.setTextColor(...SLATE);
      doc.text(label, lx, y + 9);
      lx -= 11;
      doc.setFillColor(...PALETTE[k % PALETTE.length]);
      doc.roundedRect(lx, y + 2.5, 7, 7, 1.5, 1.5, 'F');
      lx -= 12;
    }
  }

  const maxRaw = Math.max(
    1,
    ...rows.map((r) => (isStacked
      ? yKeys.reduce((s, k) => s + (Number(r[k]) || 0), 0)
      : Math.max(...yKeys.map((k) => Number(r[k]) || 0))))
  );
  const yMax = niceCeiling(maxRaw);

  // Horizontal gridlines + Y-axis labels
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const frac = i / ticks;
    const gy = plotY + plotH - frac * plotH;
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.5);
    doc.line(plotX, gy, plotX + plotW, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    const val = Math.round(yMax * frac);
    doc.text(val >= 1000 ? `${(val / 1000).toFixed(1)}k` : String(val), plotX - 4, gy + 2, { align: 'right' });
  }

  const slotW = plotW / rows.length;
  const barW = Math.min(34, slotW * 0.56);

  rows.forEach((r, idx) => {
    const bx = plotX + idx * slotW + (slotW - barW) / 2;
    let currBottom = plotY + plotH;

    if (isStacked) {
      yKeys.forEach((k, ki) => {
        const val = Number(r[k]) || 0;
        const segH = (val / yMax) * plotH;
        if (segH > 0) {
          doc.setFillColor(...PALETTE[ki % PALETTE.length]);
          doc.rect(bx, currBottom - segH, barW, segH, 'F');
          currBottom -= segH;
        }
      });

      const lines = compactBinLabel(r[chart.xKey]);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(...SLATE);
      lines.forEach((ln, li) => {
        doc.text(ln, bx + barW / 2, plotY + plotH + 9 + li * 7.5, { align: 'center' });
      });
    } else {
      const val = Number(r[yKeys[0]]) || 0;
      const barH = (val / yMax) * plotH;
      const rgb = PALETTE[idx % PALETTE.length];
      doc.setFillColor(...rgb);
      if (barH > 0) {
        doc.roundedRect(bx, plotY + plotH - barH, barW, barH, 3, 3, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...DARK);
      doc.text(val.toLocaleString(), bx + barW / 2, Math.max(plotY + 4, plotY + plotH - barH - 4), { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...SLATE);
      const lbl = doc.splitTextToSize(String(r[chart.xKey]), slotW - 4)[0];
      doc.text(lbl, bx + barW / 2, plotY + plotH + 11, { align: 'center' });
    }
  });
}

function drawHorizontalSignalBars(doc, chart, x, y, w, h) {
  const rows = chart.data || [];
  const yKey = (chart.yKeys && chart.yKeys[0]) || 'spread';
  if (rows.length === 0) return;

  const labelW = Math.min(82, w * 0.36);
  const valW = 34;
  const trackX = x + labelW;
  const trackW = Math.max(50, w - labelW - valW);
  const maxVal = Math.max(10, niceCeiling(Math.max(...rows.map((r) => Number(r[yKey]) || 0))));

  const rowH = Math.min(22, (h - 8) / rows.length);
  const barH = Math.min(11, rowH * 0.56);
  let ry = y + 6 + (h - 8 - rowH * rows.length) / 2;

  rows.forEach((r, idx) => {
    const val = Number(r[yKey]) || 0;
    const fillW = Math.max(3, (val / maxVal) * trackW);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    const name = doc.splitTextToSize(String(r[chart.xKey]), labelW - 6)[0];
    doc.text(name, x + labelW - 6, ry + barH * 0.78, { align: 'right' });

    doc.setFillColor(...SOFT_BG);
    doc.roundedRect(trackX, ry, trackW, barH, 3, 3, 'F');

    doc.setFillColor(...(idx === 0 ? CYAN_DARK : TEAL));
    doc.roundedRect(trackX, ry, fillW, barH, 3, 3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...DARK);
    doc.text(`${val}%`, trackX + trackW + 6, ry + barH * 0.78);

    ry += rowH;
  });
}

function drawTrendChart(doc, chart, x, y, w, h) {
  const rows = chart.data || [];
  const yKey = (chart.yKeys && chart.yKeys[0]) || 'rate';
  if (rows.length === 0) return;

  const isArea = chart.type === 'area';
  const padL = 28;
  const padR = 10;
  const padT = 12;
  const padB = 24;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxRaw = Math.max(10, ...rows.map((r) => Number(r[yKey]) || 0));
  const yMax = Math.min(100, niceCeiling(maxRaw));

  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const frac = i / ticks;
    const gy = plotY + plotH - frac * plotH;
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.5);
    doc.line(plotX, gy, plotX + plotW, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(`${Math.round(yMax * frac)}%`, plotX - 4, gy + 2, { align: 'right' });
  }

  const pts = rows.map((r, idx) => {
    const px = rows.length === 1
      ? plotX + plotW / 2
      : plotX + (idx / (rows.length - 1)) * plotW;
    const val = Number(r[yKey]) || 0;
    const py = plotY + plotH - (val / yMax) * plotH;
    return { x: px, y: py, val, rawLabel: r[chart.xKey] };
  });

  if (isArea && pts.length >= 2) {
    const polyPts = [
      ...pts.map((p) => [p.x, p.y]),
      [pts[pts.length - 1].x, plotY + plotH],
      [pts[0].x, plotY + plotH],
    ];
    const deltas = [];
    for (let i = 1; i < polyPts.length; i++) {
      deltas.push([polyPts[i][0] - polyPts[i - 1][0], polyPts[i][1] - polyPts[i - 1][1]]);
    }
    doc.setFillColor(219, 246, 248);
    doc.lines(deltas, polyPts[0][0], polyPts[0][1], [1, 1], 'F', true);
  }

  // Trend line
  doc.setDrawColor(...(isArea ? CYAN_DARK : TEAL));
  doc.setLineWidth(1.8);
  for (let i = 0; i < pts.length - 1; i++) {
    doc.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
  }

  // Data nodes, value tags & X-axis labels
  pts.forEach((p) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...(isArea ? CYAN_DARK : TEAL));
    doc.setLineWidth(1.4);
    doc.circle(p.x, p.y, 2.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...DARK);
    doc.text(`${p.val}%`, p.x, Math.max(plotY + 4, p.y - 5), { align: 'center' });

    const lines = compactBinLabel(p.rawLabel);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE);
    lines.forEach((ln, li) => {
      doc.text(ln, p.x, plotY + plotH + 9 + li * 7.5, { align: 'center' });
    });
  });
}

function drawVectorChart(doc, chart, x, y, w, h) {
  switch (chart.type) {
    case 'donut':
      drawDonutChart(doc, chart, x, y, w, h);
      break;
    case 'bar':
    case 'stackedBar':
      drawBarOrStacked(doc, chart, x, y, w, h);
      break;
    case 'hbar':
      drawHorizontalSignalBars(doc, chart, x, y, w, h);
      break;
    case 'area':
    case 'line':
      drawTrendChart(doc, chart, x, y, w, h);
      break;
    default:
      drawBarOrStacked(doc, chart, x, y, w, h);
      break;
  }
}

export async function exportVisualReportPdf({
  fileName,
  targetColumn,
  meta,
  view,
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 34;
  const contentWidth = pageWidth - margin * 2;

  let y = 34;

  const ensureSpace = (needed) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 36;
    }
  };

  // 1. Executive Header Banner
  const bannerH = 82;
  doc.setFillColor(...DARK_TEAL);
  doc.roundedRect(margin, y, contentWidth, bannerH, 10, 10, 'F');
  doc.setFillColor(...CYAN);
  doc.roundedRect(margin, y, contentWidth, 4, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(153, 246, 228);
  doc.text('DATANOVA · VISUAL ANALYTICS REPORT', margin + 18, y + 22);

  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  const titleText = doc.splitTextToSize(fileName || 'Dataset Visual Report', contentWidth - 170)[0];
  doc.text(titleText, margin + 18, y + 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 235, 231);
  const metaParts = [
    `Target: ${targetColumn || '—'}`,
    meta ? `${meta.total.toLocaleString()} rows` : null,
    meta ? `${meta.numericColsCount} numeric features` : null,
    `${(view.charts || []).length} visuals`,
  ].filter(Boolean);
  doc.text(metaParts.join('   ·   '), margin + 18, y + 63);

  doc.setFontSize(8.5);
  doc.setTextColor(180, 220, 216);
  doc.text(new Date().toLocaleDateString(), margin + contentWidth - 18, y + 22, { align: 'right' });

  y += bannerH + 16;

  // 2. KPI Strip Cards
  const kpis = view.kpis || [];
  if (kpis.length > 0) {
    const gap = 8;
    const kpiW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
    const kpiH = 52;
    ensureSpace(kpiH + 14);

    kpis.forEach((k, idx) => {
      const kx = margin + idx * (kpiW + gap);
      doc.setFillColor(...SOFT_BG);
      doc.setDrawColor(...BORDER);
      doc.roundedRect(kx, y, kpiW, kpiH, 7, 7, 'FD');

      doc.setFillColor(...TEAL);
      doc.rect(kx + 8, y + 8, 18, 2.5, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      const lbl = doc.splitTextToSize(String(k.label).toUpperCase(), kpiW - 14)[0];
      doc.text(lbl, kx + 8, y + 22);

      doc.setFontSize(13.5);
      doc.setTextColor(...DARK);
      doc.text(String(k.value), kx + 8, y + 41);
    });

    y += kpiH + 18;
  }

  // 3. Executive Findings Panel
  const insights = view.insights || [];
  if (insights.length > 0) {
    const wrappedInsights = insights.map((line) => doc.splitTextToSize(line, contentWidth - 52));
    const boxHeight = 32 + wrappedInsights.reduce((acc, lines) => acc + lines.length * 12 + 8, 0);
    ensureSpace(boxHeight + 16);

    doc.setFillColor(248, 251, 250);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(margin, y, contentWidth, boxHeight, 8, 8, 'FD');
    doc.setFillColor(...TEAL);
    doc.rect(margin, y + 6, 3.5, boxHeight - 12, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...DARK_TEAL);
    doc.text('Executive Findings', margin + 14, y + 20);

    let iy = y + 36;
    wrappedInsights.forEach((lines, idx) => {
      doc.setFillColor(220, 244, 240);
      doc.roundedRect(margin + 14, iy - 9, 18, 13, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...DARK_TEAL);
      doc.text(String(idx + 1).padStart(2, '0'), margin + 23, iy, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(...SLATE);
      doc.text(lines, margin + 39, iy);
      iy += lines.length * 12 + 8;
    });

    y += boxHeight + 18;
  }

  // 4. Crisp Vector Visual Charts (2-up grid)
  const charts = view.charts || [];
  const visualCharts = charts.filter((chart) => chart.type !== 'table');
  const tableCharts = charts.filter((chart) => chart.type === 'table');

  if (visualCharts.length > 0) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...DARK_TEAL);
    doc.text('Visual Charts', margin, y);
    y += 12;

    const colGap = 12;
    const halfW = (contentWidth - colGap) / 2;

    for (let i = 0; i < visualCharts.length; i += 2) {
      const pair = visualCharts.slice(i, i + 2);
      const isSingle = pair.length === 1;
      const cardW = isSingle ? contentWidth : halfW;
      const plotH = 148;

      const cardHeights = pair.map((chart) => {
        const capW = cardW - 22;
        const capLines = chart.explanation ? doc.splitTextToSize(chart.explanation, capW) : [];
        return 34 + plotH + (capLines.length ? capLines.length * 10.5 + 12 : 10);
      });
      const rowH = Math.max(...cardHeights);

      ensureSpace(rowH + 12);

      pair.forEach((chart, pi) => {
        const cx = margin + pi * (halfW + colGap);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.75);
        doc.roundedRect(cx, y, cardW, rowH, 8, 8, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(...DARK);
        const title = doc.splitTextToSize(chart.title, cardW - 92)[0];
        doc.text(title, cx + 11, y + 19);

        const pillLabel = TYPE_LABELS[chart.type] || 'CHART';
        doc.setFillColor(...SOFT_BG);
        doc.roundedRect(cx + cardW - 76, y + 8, 65, 14, 4, 4, 'F');
        doc.setFontSize(6.8);
        doc.setTextColor(...DARK_TEAL);
        doc.text(pillLabel, cx + cardW - 43.5, y + 17.5, { align: 'center' });

        const plotX = cx + 11;
        const plotY = y + 30;
        const innerW = cardW - 22;

        drawVectorChart(doc, chart, plotX, plotY, innerW, plotH);

        if (chart.explanation) {
          const capLines = doc.splitTextToSize(chart.explanation, innerW);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(...MUTED);
          doc.text(capLines, cx + 11, plotY + plotH + 10);
        }
      });

      y += rowH + 12;
    }
  }

  // 5. Structured Data Tables
  if (tableCharts.length > 0) {
    tableCharts.forEach((chart) => {
      ensureSpace(90);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...DARK_TEAL);
      doc.text(chart.title, margin, y);
      y += 12;

      if (chart.explanation) {
        const exLines = doc.splitTextToSize(chart.explanation, contentWidth);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...SLATE);
        doc.text(exLines, margin, y + 2);
        y += exLines.length * 11 + 8;
      }

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [chart.columns],
        body: chart.rows,
        theme: 'striped',
        styles: { fontSize: 8.5, cellPadding: 5, textColor: DARK },
        headStyles: { fillColor: DARK_TEAL, textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: SOFT_BG },
      });

      y = doc.lastAutoTable.finalY + 20;
    });
  }

  // 6. Footer on every page
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 34, pageWidth - margin, pageHeight - 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Datanova Visual Analytics · ${fileName || 'Dataset'}`, margin, pageHeight - 20);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 20, { align: 'right' });
  }

  const outName = (fileName || 'dataset').replace(/\.csv$/i, '') + '_visual_report.pdf';
  doc.save(outName);
}

// Computes everything a "Visual Reports" / "Reports" dashboard needs from a
// dataset — KPI numbers, chart-ready data arrays, and plain-English insight
// sentences. Deliberately self-contained (no imports from dataUtils.js).
//
// IMPORTANT: callers should pass in data that has been cleaned (missing
// values handled, duplicates removed, categoricals encoded) but NOT yet
// scaled/outlier-capped — otherwise every number here is a z-score, not a
// real-world value, and the report reads as gibberish to a human. See
// state.preScaleData in store.jsx.

const POSITIVE_HINTS = ['pass', 'yes', 'true', '1', 'success', 'approved', 'positive', 'good'];

function isNumericColumn(col, data, dtypes) {
  if (dtypes && dtypes[col] && dtypes[col].type) return dtypes[col].type === 'numeric';
  return data.some((r) => typeof r[col] === 'number');
}

function uniqueValues(data, col) {
  const set = new Set();
  data.forEach((r) => { if (r[col] !== null && r[col] !== undefined && r[col] !== '') set.add(r[col]); });
  return Array.from(set);
}

function pickPositiveClass(classes, data, targetColumn) {
  const hit = classes.find((c) => POSITIVE_HINTS.includes(String(c).toLowerCase()));
  if (hit !== undefined) return hit;
  const counts = classes.map((c) => ({ c, n: data.filter((r) => r[targetColumn] === c).length }));
  counts.sort((a, b) => a.n - b.n);
  return counts[0].c;
}

// Picks a label decimal precision based on the column's overall range, not
// the magnitude of individual numbers — avoids adjacent bins rounding to
// the same-looking label (e.g. "-1--1") on tightly-scaled columns.
function decimalsForRange(range) {
  if (range === 0) return 2;
  if (range < 1) return 3;
  if (range < 10) return 2;
  if (range < 100) return 1;
  return 0;
}

function binColumn(data, col, binCount = 6) {
  const values = data.map((r) => r[col]).filter((v) => typeof v === 'number');
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return []; // no variation — caller should skip this column entirely

  const decimals = decimalsForRange(max - min);
  const width = (max - min) / binCount;
  const bins = Array.from({ length: binCount }, (_, i) => {
    const lo = min + i * width;
    const hi = i === binCount - 1 ? max : min + (i + 1) * width;
    return { lo, hi, label: `${lo.toFixed(decimals)} to ${hi.toFixed(decimals)}`, rows: [] };
  });
  data.forEach((r) => {
    const v = r[col];
    if (typeof v !== 'number') return;
    let idx = Math.floor((v - min) / width);
    if (idx >= binCount) idx = binCount - 1;
    if (idx < 0) idx = 0;
    bins[idx].rows.push(r);
  });
  return bins.filter((b) => b.rows.length > 0);
}

function summarizeNumeric(data, col) {
  const vals = data.map((r) => r[col]).filter((v) => typeof v === 'number' && !Number.isNaN(v)).sort((a, b) => a - b);
  if (vals.length === 0) return null;
  const min = vals[0];
  const max = vals[vals.length - 1];
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const mid = Math.floor(vals.length / 2);
  const median = vals.length % 2 === 0 ? (vals[mid - 1] + vals[mid]) / 2 : vals[mid];
  const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  const std = Math.sqrt(variance);
  const dec = decimalsForRange(max - min);
  return {
    col,
    min: min.toFixed(dec),
    mean: mean.toFixed(Math.max(1, dec)),
    median: median.toFixed(Math.max(1, dec)),
    max: max.toFixed(dec),
    std: std.toFixed(Math.max(1, dec)),
  };
}

export function computeDashboard(data, columns, dtypes, targetColumn) {
  if (!data || data.length === 0 || !targetColumn) {
    return { ok: false, reason: 'No data or target column selected.' };
  }

  const classes = uniqueValues(data, targetColumn);
  if (classes.length !== 2) {
    return { ok: false, reason: 'Visual dashboards need a target column with exactly 2 outcome values (e.g. Pass/Fail). Pick one in Datasets → Overview.' };
  }

  const positiveClass = pickPositiveClass(classes, data, targetColumn);
  const negativeClass = classes.find((c) => c !== positiveClass);
  const isPositive = (r) => r[targetColumn] === positiveClass;

  const total = data.length;
  const positiveCount = data.filter(isPositive).length;
  const negativeCount = total - positiveCount;
  const overallRate = total > 0 ? positiveCount / total : 0;

  const allNumericCols = columns.filter((c) => c !== targetColumn && isNumericColumn(c, data, dtypes));

  // Score every numeric column by how strongly the outcome rate swings across bins.
  const candidates = allNumericCols
    .map((col) => {
      const bins = binColumn(data, col, 6);
      if (bins.length < 2) return null;
      const rates = bins.map((b) => b.rows.filter(isPositive).length / b.rows.length);
      const spread = Math.max(...rates) - Math.min(...rates);
      return { col, bins, rates, spread };
    })
    .filter(Boolean)
    .sort((a, b) => b.spread - a.spread);

  const top = candidates.slice(0, 3);

  // KPI cards
  const kpis = [
    { label: 'Total Rows', value: total.toLocaleString() },
    { label: `${String(positiveClass)} Rate`, value: `${(overallRate * 100).toFixed(1)}%` },
    { label: 'Features Analyzed', value: String(allNumericCols.length) },
    ...allNumericCols.slice(0, 2).map((col) => {
      const vals = data.map((r) => r[col]).filter((v) => typeof v === 'number');
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      return { label: `Avg ${col}`, value: avg.toFixed(2) };
    }),
  ];

  const charts = [];

  // 1. Outcome Share Donut
  const majorityClass = classes.reduce((a, b) =>
    data.filter((r) => r[targetColumn] === a).length >= data.filter((r) => r[targetColumn] === b).length ? a : b
  );
  const imbalanceRatio = total > 0 ? (data.filter((r) => r[targetColumn] === majorityClass).length / total) : 0;
  const classSeries = classes.map((c) => {
    const count = data.filter((r) => r[targetColumn] === c).length;
    return { name: String(c), count, pct: Number(((count / Math.max(1, total)) * 100).toFixed(1)) };
  });

  charts.push({
    type: 'donut',
    category: 'distributions',
    title: 'Outcome Share Breakdown',
    data: classSeries,
    xKey: 'name',
    yKeys: ['count'],
    explanation: `"${String(positiveClass)}" accounts for ${(overallRate * 100).toFixed(1)}% (${positiveCount.toLocaleString()} rows) vs "${String(negativeClass)}" at ${((1 - overallRate) * 100).toFixed(1)}% (${negativeCount.toLocaleString()} rows).`,
  });

  // 2. Outcome Distribution Bar
  charts.push({
    type: 'bar',
    category: 'distributions',
    title: 'Outcome Distribution',
    data: classSeries,
    xKey: 'name',
    yKeys: ['count'],
    explanation: `Shows row counts per outcome category. "${String(majorityClass)}" represents ${(imbalanceRatio * 100).toFixed(1)}% of records — a useful check for class balance before evaluating model accuracy.`,
  });

  // 3. Feature Signal Strength (spread across bins)
  if (candidates.length > 0) {
    charts.push({
      type: 'hbar',
      category: 'drivers',
      title: 'Feature Signal Strength',
      data: candidates.slice(0, 7).map((c) => ({
        feature: c.col,
        spread: Number((c.spread * 100).toFixed(1)),
      })),
      xKey: 'feature',
      yKeys: ['spread'],
      explanation: `Measures how sharply the ${String(positiveClass).toLowerCase()} rate shifts from a feature's lowest bin to its highest bin. Wider spread indicates stronger predictive separation.`,
    });
  }

  // 4. Primary Driver Area Trend + Secondary Line Trends
  top.forEach(({ col, bins, rates }, idx) => {
    const bestIdx = rates.indexOf(Math.max(...rates));
    const worstIdx = rates.indexOf(Math.min(...rates));
    charts.push({
      type: idx === 0 ? 'area' : 'line',
      category: 'drivers',
      title: `${String(positiveClass)} Rate by ${col}`,
      data: bins.map((b, i) => ({ bin: b.label, rate: Number((rates[i] * 100).toFixed(1)) })),
      xKey: 'bin',
      yKeys: ['rate'],
      explanation: `Rows in the ${bins[bestIdx].label} range reach a ${(rates[bestIdx] * 100).toFixed(1)}% ${String(positiveClass).toLowerCase()} rate, compared to ${(rates[worstIdx] * 100).toFixed(1)}% in ${bins[worstIdx].label}.`,
    });
  });

  // 5. Outcome Mix Stacked Bar for primary column
  if (top.length > 0) {
    const { col: primaryCol, bins } = top[0];
    const richestBin = bins.reduce((a, b) => (b.rows.length > a.rows.length ? b : a), bins[0]);

    charts.push({
      type: 'stackedBar',
      category: 'distributions',
      title: `Outcome Mix by ${primaryCol} Range`,
      data: bins.map((b) => ({
        range: b.label,
        [String(positiveClass)]: b.rows.filter(isPositive).length,
        [String(negativeClass)]: b.rows.filter((r) => !isPositive(r)).length,
      })),
      xKey: 'range',
      yKeys: [String(positiveClass), String(negativeClass)],
      explanation: `Raw counts of "${String(positiveClass)}" vs "${String(negativeClass)}" per ${primaryCol} range. The ${richestBin.label} range holds the most samples (${richestBin.rows.length} rows).`,
    });

    // 6. Primary Feature Summary Table
    charts.push({
      type: 'table',
      category: 'tables',
      title: `${primaryCol} Breakdown Table`,
      columns: [primaryCol + ' Range', 'Total', String(positiveClass), String(negativeClass), 'Rate'],
      rows: bins.map((b) => {
        const pos = b.rows.filter(isPositive).length;
        return [b.label, b.rows.length, pos, b.rows.length - pos, `${((pos / b.rows.length) * 100).toFixed(1)}%`];
      }),
      explanation: `Exact row counts and conversion rates across each ${primaryCol} bracket.`,
    });
  }

  // 7. Numeric Feature Profile Table
  const numericProfiles = allNumericCols.slice(0, 8).map((c) => summarizeNumeric(data, c)).filter(Boolean);
  if (numericProfiles.length > 0) {
    charts.push({
      type: 'table',
      category: 'tables',
      title: 'Numeric Feature Profile',
      columns: ['Column', 'Min', 'Mean', 'Median', 'Max', 'Std Dev'],
      rows: numericProfiles.map((p) => [p.col, p.min, p.mean, p.median, p.max, p.std]),
      explanation: 'Distribution summary (center, spread, and extremes) across numeric columns before scaling.',
    });
  }

  // Plain-English insight bullets
  const insights = [];
  insights.push(`This dataset has ${total.toLocaleString()} rows, with an overall ${String(positiveClass).toLowerCase()} rate of ${(overallRate * 100).toFixed(1)}% (${positiveCount.toLocaleString()} of ${total.toLocaleString()}).`);

  if (top.length > 0) {
    const { col, bins, rates } = top[0];
    const bestIdx = rates.indexOf(Math.max(...rates));
    const worstIdx = rates.indexOf(Math.min(...rates));
    insights.push(`${col} shows the clearest split of any column analyzed — rows in the ${bins[bestIdx].label} range have a ${(rates[bestIdx] * 100).toFixed(1)}% ${String(positiveClass).toLowerCase()} rate, compared to ${(rates[worstIdx] * 100).toFixed(1)}% in the ${bins[worstIdx].label} range.`);
  }
  if (top.length > 1) {
    const { col } = top[1];
    const vals = data.map((r) => r[col]).filter((v) => typeof v === 'number');
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    insights.push(`${col} also shows a meaningful relationship with the outcome (average value ${avg.toFixed(2)}) — see the trend chart below for the full breakdown.`);
  }
  insights.push(`${String(negativeClass)} outcomes made up ${(((total - positiveCount) / total) * 100).toFixed(1)}% of rows — worth a closer look if this is higher than expected for your use case.`);

  return {
    ok: true,
    targetColumn,
    positiveClass,
    negativeClass,
    kpis,
    charts,
    insights,
    meta: {
      total,
      positiveCount,
      negativeCount,
      overallRate,
      numericColsCount: allNumericCols.length,
      totalCols: columns.length,
    },
  };
}

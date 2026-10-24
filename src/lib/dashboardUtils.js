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
  const overallRate = total > 0 ? positiveCount / total : 0;

  const allNumericCols = columns.filter((c) => c !== targetColumn && isNumericColumn(c, data, dtypes));

  // For every numeric column, bin it and score how much the outcome rate
  // actually swings across those bins. Columns with near-zero variation
  // (constant, or barely-there spread) get dropped instead of producing a
  // chart that compares a bin to itself.
  const candidates = allNumericCols
    .map((col) => {
      const bins = binColumn(data, col, 6);
      if (bins.length < 2) return null;
      const rates = bins.map((b) => b.rows.filter(isPositive).length / b.rows.length);
      const spread = Math.max(...rates) - Math.min(...rates);
      return { col, bins, rates, spread };
    })
    .filter(Boolean)
    .sort((a, b) => b.spread - a.spread); // most informative first

  const top = candidates.slice(0, 2);

  // KPI cards
  const kpis = [
    { label: 'Total Rows', value: total.toLocaleString() },
    { label: `${String(positiveClass)} Rate`, value: `${(overallRate * 100).toFixed(1)}%` },
    ...allNumericCols.slice(0, 3).map((col) => {
      const vals = data.map((r) => r[col]).filter((v) => typeof v === 'number');
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      return { label: `Avg ${col}`, value: avg.toFixed(2) };
    }),
  ];

  const charts = [];

  // 1. Outcome distribution
  const majorityClass = classes.reduce((a, b) =>
    data.filter((r) => r[targetColumn] === a).length >= data.filter((r) => r[targetColumn] === b).length ? a : b
  );
  const imbalanceRatio = total > 0 ? (data.filter((r) => r[targetColumn] === majorityClass).length / total) : 0;
  charts.push({
    type: 'bar',
    title: 'Outcome Distribution',
    data: classes.map((c) => ({ name: String(c), count: data.filter((r) => r[targetColumn] === c).length })),
    xKey: 'name',
    yKeys: ['count'],
    explanation: `This chart shows how many rows fall into each outcome category. "${String(majorityClass)}" makes up ${(imbalanceRatio * 100).toFixed(1)}% of the dataset. This matters because a heavily skewed split can bias a model toward always predicting the majority class — worth keeping in mind when judging accuracy, since a model could score well just by guessing "${String(majorityClass)}" every time.`,
  });

  // 2. Rate-by-bin line chart for each of the top (most informative) columns
  top.forEach(({ col, bins, rates }) => {
    const best = bins.reduce((a, b, i) => (rates[i] > rates[bins.indexOf(a)] ? b : a), bins[0]);
    const bestIdx = bins.indexOf(best);
    const worstIdx = rates.indexOf(Math.min(...rates));
    charts.push({
      type: 'line',
      title: `${String(positiveClass)} Rate by ${col}`,
      data: bins.map((b, i) => ({ bin: b.label, rate: Number((rates[i] * 100).toFixed(1)) })),
      xKey: 'bin',
      yKeys: ['rate'],
      explanation: `This chart tracks how the ${String(positiveClass).toLowerCase()} rate changes across different ${col} ranges — rows in the ${bins[bestIdx].label} range reach a ${(rates[bestIdx] * 100).toFixed(1)}% rate, compared to ${(rates[worstIdx] * 100).toFixed(1)}% in the ${bins[worstIdx].label} range. It matters because it reveals whether higher or lower ${col} is associated with a better outcome, which can point to a practical threshold worth acting on.`,
    });
  });

  // 3 & 4. Outcome mix (stacked) + summary table, reusing the SAME bins
  // already computed for the top column's line chart above — so the two
  // charts about that column actually agree with each other.
  if (top.length > 0) {
    const { col: primaryCol, bins } = top[0];
    const richestBin = bins.reduce((a, b) => (b.rows.length > a.rows.length ? b : a), bins[0]);

    charts.push({
      type: 'stackedBar',
      title: `Outcome Mix by ${primaryCol} Range`,
      data: bins.map((b) => ({
        range: b.label,
        [String(positiveClass)]: b.rows.filter(isPositive).length,
        [String(negativeClass)]: b.rows.filter((r) => !isPositive(r)).length,
      })),
      xKey: 'range',
      yKeys: [String(positiveClass), String(negativeClass)],
      explanation: `This chart breaks down the raw counts of ${String(positiveClass).toLowerCase()} and ${String(negativeClass).toLowerCase()} outcomes within each ${primaryCol} range, rather than just a percentage. It matters because a range can show a high rate but have very few rows in it — for example, the ${richestBin.label} range has the most rows (${richestBin.rows.length}), making its rate the most statistically reliable of the group.`,
    });

    charts.push({
      type: 'table',
      title: `${primaryCol} Summary`,
      columns: [primaryCol + ' Range', 'Total', String(positiveClass), String(negativeClass), 'Rate'],
      rows: bins.map((b) => {
        const pos = b.rows.filter(isPositive).length;
        return [b.label, b.rows.length, pos, b.rows.length - pos, `${((pos / b.rows.length) * 100).toFixed(1)}%`];
      }),
      explanation: `This table lists the exact row counts and rates behind the two charts above, for ${primaryCol}. It's useful as a precise reference when documenting findings or setting specific thresholds, rather than reading approximate values off a chart.`,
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
    insights.push(`${col} also shows a meaningful relationship with the outcome (average value ${avg.toFixed(2)}) — see the chart below for the full breakdown.`);
  }
  insights.push(`${String(negativeClass)} outcomes made up ${(((total - positiveCount) / total) * 100).toFixed(1)}% of rows — worth a closer look if this is higher than expected for your use case.`);

  return { ok: true, targetColumn, positiveClass, negativeClass, kpis, charts, insights };
}
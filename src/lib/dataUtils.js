export const STEP_ORDER = ['inspect', 'missing', 'duplicates', 'encoding', 'scaling', 'outliers', 'ready'];

export function isMissing(v) {
  return v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
}
export function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
export function mean(arr) { return arr.reduce((a, b) => a + b, 0) / (arr.length || 1); }
export function std(arr, m) {
  const mu = m === undefined ? mean(arr) : m;
  const v = mean(arr.map((x) => (x - mu) * (x - mu)));
  return Math.sqrt(v) || 1;
}
export function mode(arr) {
  const counts = new Map();
  arr.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  let best = null, bestC = -1;
  counts.forEach((c, v) => { if (c > bestC) { bestC = c; best = v; } });
  return best;
}
export function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return s + 's ago';
  const m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
  return Math.floor(h / 24) + 'd ago';
}
export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function inferDtype(colName, rows) {
  let numCount = 0, boolCount = 0, total = 0;
  const uniq = new Set();
  rows.forEach((r) => {
    const v = r[colName];
    if (isMissing(v)) return;
    total++; uniq.add(v);
    if (typeof v === 'boolean') boolCount++;
    else if (typeof v === 'number' && !Number.isNaN(v)) numCount++;
  });
  if (total === 0) return { type: 'unknown', unique: 0 };
  if (boolCount / total > 0.9) return { type: 'bool', unique: uniq.size };
  if (numCount / total > 0.9) return { type: 'numeric', unique: uniq.size };
  return { type: 'categorical', unique: uniq.size };
}
export function recomputeDtypes(columns, data) {
  const dtypes = {};
  columns.forEach((c) => { dtypes[c] = inferDtype(c, data); });
  return dtypes;
}

export function countMissing(rows, columns) {
  let n = 0;
  rows.forEach((r) => columns.forEach((c) => { if (isMissing(r[c])) n++; }));
  return n;
}
export function countDuplicates(rows, columns) {
  const seen = new Set(); let dup = 0;
  rows.forEach((r) => {
    const key = columns.map((c) => String(r[c])).join('\u0001');
    if (seen.has(key)) dup++; else seen.add(key);
  });
  return dup;
}
export function currentStats(data, columns, dtypes) {
  const rows = data;
  const missing = countMissing(rows, columns);
  const duplicates = countDuplicates(rows, columns);
  const typeCounts = { numeric: 0, categorical: 0, bool: 0, unknown: 0 };
  columns.forEach((c) => { const t = dtypes[c]?.type || 'unknown'; typeCounts[t] = (typeCounts[t] || 0) + 1; });
  return {
    rows: rows.length, cols: columns.length, missing,
    missingPct: rows.length && columns.length ? (missing / (rows.length * columns.length)) * 100 : 0,
    duplicates, typeCounts,
  };
}
export function guessTargetColumn(columns, dtypes) {
  for (const c of columns) {
    const d = dtypes[c];
    if (d && d.unique === 2) return c;
  }
  return columns[columns.length - 1] || null;
}

/**
 * Run a single cleaning-pipeline step against a mutable working copy of
 * {data, columns}. Returns { data, columns, detail, logMessage }.
 * Mirrors the original site's step-by-step CSV cleaning exactly.
 */
export function runCleanStep(key, { data, columns, dtypes, targetColumn }) {
  let nextData = data;
  let nextColumns = columns;
  let detail = {};
  let logMessage = '';

  if (key === 'inspect') {
    const st = currentStats(data, columns, dtypes);
    detail = st;
    logMessage = `Dataset inspected — ${st.rows} rows, ${st.cols} columns`;
  } else if (key === 'missing') {
    nextData = clone(data);
    let filled = 0;
    columns.forEach((c) => {
      if (c === targetColumn) return;
      const dtype = dtypes[c]?.type;
      const present = data.map((r) => r[c]).filter((v) => !isMissing(v));
      if (present.length === 0) return;
      const fillVal = dtype === 'numeric' ? mean(present) : mode(present);
      nextData.forEach((r) => { if (isMissing(r[c])) { r[c] = fillVal; filled++; } });
    });
    detail = { filled };
    logMessage = `Imputed ${filled} missing values`;
  } else if (key === 'duplicates') {
    const seen = new Set(); const out = []; let removed = 0;
    data.forEach((r) => {
      const k = columns.map((c) => String(r[c])).join('\u0001');
      if (seen.has(k)) removed++; else { seen.add(k); out.push(r); }
    });
    nextData = out;
    detail = { removed };
    logMessage = `Removed ${removed} duplicate rows`;
  } else if (key === 'encoding') {
    nextData = clone(data);
    nextColumns = columns.slice();
    let colsEncoded = 0, newCols = 0;
    const columnsSnapshot = columns.slice();
    columnsSnapshot.forEach((c) => {
      if (c === targetColumn) return;
      const dtype = dtypes[c]?.type;
      if (dtype === 'bool') {
        nextData.forEach((r) => { r[c] = r[c] ? 1 : 0; });
      } else if (dtype === 'categorical') {
        const counts = new Map();
        nextData.forEach((r) => counts.set(r[c], (counts.get(r[c]) || 0) + 1));
        let cats = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
        if (cats.length > 10) {
          const top = new Set(cats.slice(0, 9));
          cats = [...cats.slice(0, 9), 'Other'];
          nextData.forEach((r) => { if (!top.has(r[c])) r[c] = 'Other'; });
        }
        cats.forEach((cat) => {
          const newName = c + '__' + String(cat).replace(/\s+/g, '_').slice(0, 16);
          nextData.forEach((r) => { r[newName] = r[c] === cat ? 1 : 0; });
          nextColumns.push(newName);
          newCols++;
        });
        nextData.forEach((r) => { delete r[c]; });
        nextColumns = nextColumns.filter((x) => x !== c);
        colsEncoded++;
      }
    });
    detail = { colsEncoded, newCols };
    logMessage = `Encoded ${colsEncoded} categorical columns into ${newCols} binary columns`;
  } else if (key === 'scaling') {
    nextData = clone(data);
    let scaled = 0;
    columns.forEach((c) => {
      if (c === targetColumn) return;
      const d = dtypes[c];
      if (!d || d.type !== 'numeric') return;
      const vals = data.map((r) => Number(r[c])).filter((v) => !Number.isNaN(v));
      if (vals.length < 2) return;
      const mu = mean(vals), sd = std(vals, mu);
      if (sd === 0) return;
      nextData.forEach((r) => { r[c] = (Number(r[c]) - mu) / sd; });
      scaled++;
    });
    detail = { scaled };
    logMessage = `Standardized ${scaled} numeric columns (z-score)`;
  } else if (key === 'outliers') {
    nextData = clone(data);
    let capped = 0;
    columns.forEach((c) => {
      if (c === targetColumn) return;
      const d = dtypes[c];
      if (!d || d.type !== 'numeric') return;
      // Binary columns (e.g. one-hot dummies) have no meaningful outliers. With IQR capping, a dummy whose
      // ones are < 25% of rows has q1 === q3, so every "1" counted as an outlier and was capped to 0 —
      // wiping the whole column to a constant.
      if (d.unique <= 2) return;
      const vals = data.map((r) => Number(r[c])).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
      if (vals.length < 4) return;
      const q1 = vals[Math.floor(vals.length * 0.25)];
      const q3 = vals[Math.floor(vals.length * 0.75)];
      const iqr = q3 - q1;
      // Same collapse can happen on skewed count-like columns (mostly one value): no spread, no outliers to cap.
      if (iqr === 0) return;
      const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
      nextData.forEach((r) => {
        const v = Number(r[c]);
        if (Number.isNaN(v)) return;
        if (v < lo) { r[c] = lo; capped++; } else if (v > hi) { r[c] = hi; capped++; }
      });
    });
    detail = { capped };
    logMessage = `Capped ${capped} outlier values (IQR method)`;
  } else if (key === 'ready') {
    logMessage = 'Dataset marked ready for modeling';
  }

  return { data: nextData, columns: nextColumns, detail, logMessage };
}

export function getPreviewRows(data, columns, preview) {
  let rows = data;
  const { search, sortCol, sortDir } = preview;
  if (search) {
    const q = search.toLowerCase();
    rows = rows.filter((r) => columns.some((c) => String(r[c]).toLowerCase().includes(q)));
  }
  if (sortCol) {
    rows = rows.slice().sort((a, b) => {
      let av = a[sortCol], bv = b[sortCol];
      if (isMissing(av)) return 1; if (isMissing(bv)) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
      return String(av).localeCompare(String(bv)) * sortDir;
    });
  }
  return rows;
}

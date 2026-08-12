import { isMissing, shuffle, sleep } from './dataUtils';

function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

export function buildTrainingMatrix(data, columns, targetColumn) {
  if (!targetColumn) return { error: 'Select a target column first.' };
  const uniq = Array.from(new Set(data.map((r) => r[targetColumn]).filter((v) => !isMissing(v))));
  if (uniq.length !== 2) {
    return { error: `Target column must have exactly 2 classes for classification (found ${uniq.length}).` };
  }
  const classes = uniq.sort((a, b) => String(a).localeCompare(String(b)));
  const featureCols = columns.filter((c) => c !== targetColumn);
  let rows = data.filter((r) => !isMissing(r[targetColumn]));
  const MAX_ROWS = 1500;
  let sampled = false;
  if (rows.length > MAX_ROWS) {
    rows = shuffle(rows.slice()).slice(0, MAX_ROWS);
    sampled = true;
  }
  const X = rows.map((r) => featureCols.map((c) => { const v = Number(r[c]); return Number.isNaN(v) ? 0 : v; }));
  const y = rows.map((r) => (r[targetColumn] === classes[1] ? 1 : 0));
  return { X, y, featureCols, classes, sampled, totalRows: rows.length };
}

function trainTestSplit(X, y, testFrac) {
  const idx = shuffle(X.map((_, i) => i));
  const nTest = Math.max(1, Math.floor(X.length * testFrac));
  const testIdx = new Set(idx.slice(0, nTest));
  const Xtr = [], ytr = [], Xte = [], yte = [];
  X.forEach((row, i) => {
    if (testIdx.has(i)) { Xte.push(row); yte.push(y[i]); } else { Xtr.push(row); ytr.push(y[i]); }
  });
  return { Xtr, ytr, Xte, yte };
}

export function evaluate(pred, actual) {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (let i = 0; i < pred.length; i++) {
    if (pred[i] === 1 && actual[i] === 1) tp++;
    else if (pred[i] === 1 && actual[i] === 0) fp++;
    else if (pred[i] === 0 && actual[i] === 0) tn++;
    else fn++;
  }
  const total = pred.length || 1;
  const accuracy = (tp + tn) / total;
  const precision = tp / ((tp + fp) || 1);
  const recall = tp / ((tp + fn) || 1);
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { accuracy, precision, recall, f1 };
}

export class LogisticRegression {
  constructor(nFeatures, lr, epochs) {
    this.w = new Array(nFeatures).fill(0);
    this.b = 0;
    this.lr = lr || 0.15;
    this.epochs = epochs || 200;
  }
  sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
  fit(X, y) {
    const n = X.length, m = this.w.length;
    for (let e = 0; e < this.epochs; e++) {
      const gw = new Array(m).fill(0); let gb = 0;
      for (let i = 0; i < n; i++) {
        const pred = this.sigmoid(dot(X[i], this.w) + this.b);
        const err = pred - y[i];
        for (let j = 0; j < m; j++) gw[j] += err * X[i][j];
        gb += err;
      }
      for (let j = 0; j < m; j++) this.w[j] -= (this.lr * gw[j]) / n;
      this.b -= (this.lr * gb) / n;
    }
  }
  predict(X) { return X.map((row) => (this.sigmoid(dot(row, this.w) + this.b) >= 0.5 ? 1 : 0)); }
  importances(featureNames) {
    const abs = this.w.map(Math.abs);
    const sum = abs.reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: abs[i] / sum }));
  }
}

function gini(y) {
  if (y.length === 0) return 0;
  const p1 = y.reduce((a, b) => a + b, 0) / y.length;
  const p0 = 1 - p1;
  return 1 - p0 * p0 - p1 * p1;
}
function buildTree(X, y, featureIdx, depth, maxDepth, minSamples, importAccum) {
  const node = {};
  const p1 = y.length ? y.reduce((a, b) => a + b, 0) / y.length : 0;
  node.pred = p1 >= 0.5 ? 1 : 0;
  if (depth >= maxDepth || y.length < minSamples || p1 === 0 || p1 === 1) { node.leaf = true; return node; }
  const baseGini = gini(y);
  let best = null;
  featureIdx.forEach((f) => {
    const vals = Array.from(new Set(X.map((r) => r[f]))).sort((a, b) => a - b);
    if (vals.length < 2) return;
    const candidates = [];
    const step = Math.max(1, Math.floor(vals.length / 8));
    for (let i = step; i < vals.length; i += step) candidates.push((vals[i - 1] + vals[i]) / 2);
    candidates.forEach((th) => {
      const leftY = [], rightY = [];
      for (let i = 0; i < X.length; i++) { if (X[i][f] <= th) leftY.push(y[i]); else rightY.push(y[i]); }
      if (leftY.length === 0 || rightY.length === 0) return;
      const wGini = (leftY.length * gini(leftY) + rightY.length * gini(rightY)) / y.length;
      const gain = baseGini - wGini;
      if (!best || gain > best.gain) best = { f, th, gain };
    });
  });
  if (!best || best.gain <= 1e-6) { node.leaf = true; return node; }
  importAccum[best.f] = (importAccum[best.f] || 0) + best.gain * y.length;
  const leftX = [], leftY = [], rightX = [], rightY = [];
  for (let i = 0; i < X.length; i++) {
    if (X[i][best.f] <= best.th) { leftX.push(X[i]); leftY.push(y[i]); } else { rightX.push(X[i]); rightY.push(y[i]); }
  }
  node.leaf = false; node.feature = best.f; node.threshold = best.th;
  node.left = buildTree(leftX, leftY, featureIdx, depth + 1, maxDepth, minSamples, importAccum);
  node.right = buildTree(rightX, rightY, featureIdx, depth + 1, maxDepth, minSamples, importAccum);
  return node;
}
function treePredict(node, row) {
  let n = node;
  while (!n.leaf) n = row[n.feature] <= n.threshold ? n.left : n.right;
  return n.pred;
}
export class DecisionTree {
  constructor(maxDepth, minSamples) { this.maxDepth = maxDepth || 5; this.minSamples = minSamples || 6; this.importAccum = {}; }
  fit(X, y) {
    const featureIdx = X[0].map((_, i) => i);
    this.importAccum = {};
    this.root = buildTree(X, y, featureIdx, 0, this.maxDepth, this.minSamples, this.importAccum);
  }
  predict(X) { return X.map((row) => treePredict(this.root, row)); }
  importances(featureNames) {
    const total = Object.values(this.importAccum).reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

export class RandomForest {
  constructor(nTrees, maxDepth, minSamples) {
    this.nTrees = nTrees || 9; this.maxDepth = maxDepth || 4; this.minSamples = minSamples || 6;
    this.trees = [];
  }
  fit(X, y) {
    this.trees = [];
    this.importAccum = {};
    for (let t = 0; t < this.nTrees; t++) {
      const idx = Array.from({ length: X.length }, () => Math.floor(Math.random() * X.length));
      const Xb = idx.map((i) => X[i]); const yb = idx.map((i) => y[i]);
      const tree = new DecisionTree(this.maxDepth, this.minSamples);
      tree.fit(Xb, yb);
      this.trees.push(tree);
      Object.entries(tree.importAccum).forEach(([f, v]) => { this.importAccum[f] = (this.importAccum[f] || 0) + v; });
    }
  }
  predict(X) {
    const all = this.trees.map((t) => t.predict(X));
    return X.map((_, i) => {
      const votes = all.map((p) => p[i]);
      const sum = votes.reduce((a, b) => a + b, 0);
      return sum >= this.trees.length / 2 ? 1 : 0;
    });
  }
  importances(featureNames) {
    const total = Object.values(this.importAccum).reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

/**
 * Runs the full training pipeline (prep -> split -> train 3 models -> pick best),
 * calling logFn(message, done) and progressFn(pct) as it goes so the UI can show
 * a live log + progress ring, exactly like the original engine.
 */
export async function trainAll(data, columns, targetColumn, logFn, progressFn) {
  const built = buildTrainingMatrix(data, columns, targetColumn);
  if (built.error) throw new Error(built.error);
  const { X, y, featureCols, classes, sampled, totalRows } = built;

  logFn(`Dataset prepared — ${totalRows} rows${sampled ? ' (sampled for speed)' : ''}`, true);
  await sleep(250); progressFn(12);
  const { Xtr, ytr, Xte, yte } = trainTestSplit(X, y, 0.2);
  logFn(`Split into ${Xtr.length} train / ${Xte.length} test rows`, true);
  await sleep(250); progressFn(24);

  const runs = [
    { name: 'Logistic Regression', build: () => new LogisticRegression(featureCols.length, 0.2, 180) },
    { name: 'Decision Tree', build: () => new DecisionTree(5, 6) },
    { name: 'Random Forest', build: () => new RandomForest(9, 4, 6) },
  ];
  const results = [];
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    logFn(`Training ${r.name}…`, false);
    await sleep(120);
    const model = r.build();
    model.fit(Xtr, ytr);
    const pred = model.predict(Xte);
    const metrics = evaluate(pred, yte);
    const importances = model.importances(featureCols).sort((a, b) => b.value - a.value);
    results.push({ name: r.name, metrics, importances });
    logFn(`${r.name} complete — ${(metrics.accuracy * 100).toFixed(1)}% accuracy`, true);
    progressFn(24 + Math.round(((i + 1) / runs.length) * 64));
    await sleep(150);
  }
  results.sort((a, b) => b.metrics.accuracy - a.metrics.accuracy);
  logFn(`Best model selected: ${results[0].name}`, true);
  progressFn(100);
  return { results, bestModel: results[0], featureCols, classes, trainedOnRows: totalRows };
}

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
  if (rows.length < 10) return { error: `Need at least 10 rows with a target value to train (found ${rows.length}).` };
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

// Stratified k-fold: every fold keeps (about) the same class ratio as the whole dataset, so a rare class
// can never be missing from a test fold. Every row is tested exactly once across the folds.
function stratifiedFolds(y, k) {
  const pos = [], neg = [];
  y.forEach((v, i) => (v === 1 ? pos : neg).push(i));
  shuffle(pos); shuffle(neg);
  const folds = Array.from({ length: k }, () => []);
  pos.forEach((i, j) => folds[j % k].push(i));
  neg.forEach((i, j) => folds[(j + pos.length) % k].push(i));
  return folds;
}

// Out-of-fold predictions: for each fold, train on the other folds and predict this one.
function crossValPredict(build, X, y, folds) {
  const preds = new Array(X.length);
  folds.forEach((testIdx) => {
    const test = new Set(testIdx);
    const Xtr = [], ytr = [];
    for (let i = 0; i < X.length; i++) if (!test.has(i)) { Xtr.push(X[i]); ytr.push(y[i]); }
    const model = build();
    model.fit(Xtr, ytr);
    const p = model.predict(testIdx.map((i) => X[i]));
    testIdx.forEach((i, j) => { preds[i] = p[j]; });
  });
  return preds;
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
    const Xf = new Float64Array(n * m); // one flat array is much faster to loop over than an array of arrays
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) Xf[i * m + j] = X[i][j];
    const w = new Float64Array(this.w), gw = new Float64Array(m);
    let b = this.b;
    for (let e = 0; e < this.epochs; e++) {
      gw.fill(0); let gb = 0;
      for (let i = 0; i < n; i++) {
        const o = i * m;
        let z = 0;
        for (let j = 0; j < m; j++) z += Xf[o + j] * w[j];
        const err = 1 / (1 + Math.exp(-(z + b))) - y[i]; // same order of arithmetic as before, so results are bit-for-bit the same
        for (let j = 0; j < m; j++) gw[j] += err * Xf[o + j];
        gb += err;
      }
      for (let j = 0; j < m; j++) w[j] -= (this.lr * gw[j]) / n;
      b -= (this.lr * gb) / n;
    }
    this.w = Array.from(w); this.b = b;
  }
  predict(X) { return X.map((row) => (this.sigmoid(dot(row, this.w) + this.b) >= 0.5 ? 1 : 0)); }
  importances(featureNames) {
    const abs = this.w.map(Math.abs);
    const sum = abs.reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: abs[i] / sum }));
  }
}

function giniFromCounts(n0, n1, n) {
  if (n === 0) return 0;
  const p0 = n0 / n, p1 = n1 / n;
  return 1 - p0 * p0 - p1 * p1;
}

function pickFeatures(featureIdx, maxFeatures) {
  if (!maxFeatures || maxFeatures >= featureIdx.length) return featureIdx;
  const pool = featureIdx.slice();
  for (let i = 0; i < maxFeatures; i++) { // partial Fisher–Yates
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, maxFeatures);
}

// Sort every column once: orders[f] lists the row numbers in increasing order of column f. Trees then only ever walk these
// sorted lists (splitting them in two at each cut) instead of re-sorting at every node, and a forest can share one sort.
function presort(X) {
  const n = X.length, m = X[0].length, orders = [];
  for (let f = 0; f < m; f++) orders.push(Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => X[a][f] - X[b][f]));
  return orders;
}

// Exact CART tree. `cnt[i]` says how many times row i is in this tree's sample (all 1 for a plain tree, bootstrap counts
// for a forest tree) and `lists[f]` holds this node's rows sorted by column f. Every cut point between two different
// values is scored with Gini, exactly as before — just without the repeated sorting.
function growSorted(X, y, cnt, lists, mark, featureIdx, depth, maxDepth, minSamples, importAccum, maxFeatures) {
  const first = lists[0], len = first.length;
  let n = 0, n1 = 0;
  for (let k = 0; k < len; k++) { const i = first[k]; n += cnt[i]; if (y[i]) n1 += cnt[i]; }
  const node = {};
  const p1 = n ? n1 / n : 0;
  node.pred = p1 >= 0.5 ? 1 : 0;
  node.p1 = p1; // share of class 1 in this node (used for probability averaging in the forest)
  if (depth >= maxDepth || n < minSamples || p1 === 0 || p1 === 1) { node.leaf = true; return node; }

  const base = giniFromCounts(n - n1, n1, n);
  const scan = (feats) => {
    let best = null;
    for (let fi = 0; fi < feats.length; fi++) {
      const f = feats[fi], list = lists[f];
      let l = 0, l1 = 0;
      for (let k = 0; k < len - 1; k++) {
        const i = list[k];
        l += cnt[i]; if (y[i]) l1 += cnt[i];
        const v = X[i][f], vNext = X[list[k + 1]][f];
        if (v === vNext) continue; // can't cut between identical values
        const r = n - l, r1 = n1 - l1;
        const gain = base - (l * giniFromCounts(l - l1, l1, l) + r * giniFromCounts(r - r1, r1, r)) / n;
        if (!best || gain > best.gain) best = { f, th: (v + vNext) / 2, gain };
      }
    }
    return best;
  };
  let best = scan(pickFeatures(featureIdx, maxFeatures));
  // Like scikit-learn: if the random feature subset has no usable split, fall back to all features.
  if ((!best || best.gain <= 1e-9) && maxFeatures && maxFeatures < featureIdx.length) best = scan(featureIdx);
  if (!best || best.gain <= 1e-9) { node.leaf = true; return node; }

  importAccum[best.f] = (importAccum[best.f] || 0) + best.gain * n;
  let nl = 0;
  for (let k = 0; k < len; k++) { const i = first[k]; const goesLeft = X[i][best.f] <= best.th; mark[i] = goesLeft ? 1 : 0; if (goesLeft) nl++; }
  const leftLists = [], rightLists = [];
  for (let f = 0; f < lists.length; f++) { // split every sorted list in two, keeping each half sorted
    const L = new Int32Array(nl), R = new Int32Array(len - nl), list = lists[f];
    let a = 0, b = 0;
    for (let k = 0; k < len; k++) { const i = list[k]; if (mark[i]) L[a++] = i; else R[b++] = i; }
    leftLists.push(L); rightLists.push(R);
  }
  node.leaf = false; node.feature = best.f; node.threshold = best.th;
  node.left = growSorted(X, y, cnt, leftLists, mark, featureIdx, depth + 1, maxDepth, minSamples, importAccum, maxFeatures);
  node.right = growSorted(X, y, cnt, rightLists, mark, featureIdx, depth + 1, maxDepth, minSamples, importAccum, maxFeatures);
  return node;
}
function treeLeaf(node, row) {
  let n = node;
  while (!n.leaf) n = row[n.feature] <= n.threshold ? n.left : n.right;
  return n;
}
function treePredict(node, row) { return treeLeaf(node, row).pred; }
export class DecisionTree {
  // maxFeatures (optional): how many features to consider at each split — used by RandomForest.
  constructor(maxDepth, minSamples, maxFeatures) {
    this.maxDepth = maxDepth || 5; this.minSamples = minSamples || 6; this.maxFeatures = maxFeatures || 0; this.importAccum = {};
  }
  fit(X, y) {
    const featureIdx = X[0].map((_, i) => i);
    this.importAccum = {};
    this.root = growSorted(X, y, new Int32Array(X.length).fill(1), presort(X), new Uint8Array(X.length), featureIdx, 0, this.maxDepth, this.minSamples, this.importAccum, this.maxFeatures);
  }
  predict(X) { return X.map((row) => treePredict(this.root, row)); }
  predictProba(X) { return X.map((row) => treeLeaf(this.root, row).p1); }
  importances(featureNames) {
    const total = Object.values(this.importAccum).reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

export class RandomForest {
  // maxFeatures: how many features each split may look at. Default 0 = all of them (bagged trees). Testing showed that
  // with a small forest (9 trees, depth 4) a random feature subset makes every tree weaker than the averaging can repair,
  // so it is only worth turning on (e.g. sqrt of the feature count) together with many more trees.
  constructor(nTrees, maxDepth, minSamples, maxFeatures) {
    this.nTrees = nTrees || 9; this.maxDepth = maxDepth || 4; this.minSamples = minSamples || 6; this.maxFeatures = maxFeatures || 0;
    this.trees = [];
  }
  fit(X, y) {
    this.trees = [];
    this.importAccum = {};
    // Each tree is trained on its own bootstrap sample of the rows (and, optionally, a random feature subset per split).
    const maxFeatures = this.maxFeatures, n = X.length;
    const featureIdx = X[0].map((_, i) => i), orders = presort(X), mark = new Uint8Array(n); // columns are sorted ONCE for the whole forest
    for (let t = 0; t < this.nTrees; t++) {
      const cnt = new Int32Array(n);
      for (let k = 0; k < n; k++) cnt[Math.floor(Math.random() * n)]++; // bootstrap: how many times each row is drawn
      const lists = orders.map((o) => o.filter((i) => cnt[i] > 0));
      const tree = new DecisionTree(this.maxDepth, this.minSamples, maxFeatures);
      tree.importAccum = {};
      tree.root = growSorted(X, y, cnt, lists, mark, featureIdx, 0, this.maxDepth, this.minSamples, tree.importAccum, maxFeatures);
      this.trees.push(tree);
      Object.entries(tree.importAccum).forEach(([f, v]) => { this.importAccum[f] = (this.importAccum[f] || 0) + v; });
    }
  }
  // Average each tree's class-1 probability (like scikit-learn) instead of counting hard votes —
  // a tree that is 90% sure now outweighs one that is 51% sure.
  predict(X) {
    const all = this.trees.map((t) => t.predictProba(X));
    return X.map((_, i) => (all.reduce((a, p) => a + p[i], 0) / this.trees.length >= 0.5 ? 1 : 0));
  }
  importances(featureNames) {
    const total = Object.values(this.importAccum).reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

/**
 * Gaussian Naive Bayes: for each class it learns the average and spread of every feature, then scores a new row by
 * how likely its values are under each class (assuming features are independent). Very fast, works on small data.
 */
export class GaussianNB {
  fit(X, y) {
    const n = X.length, m = X[0].length;
    // Same variance floor as scikit-learn: 1e-9 x the largest feature variance (keeps constant columns from dividing by ~0).
    let maxVar = 0;
    for (let j = 0; j < m; j++) {
      let mu = 0; for (let i = 0; i < n; i++) mu += X[i][j]; mu /= n;
      let v = 0; for (let i = 0; i < n; i++) v += (X[i][j] - mu) * (X[i][j] - mu);
      maxVar = Math.max(maxVar, v / n);
    }
    const eps = 1e-9 * maxVar || 1e-12;
    this.stats = [0, 1].map((c) => {
      const rows = []; for (let i = 0; i < n; i++) if (y[i] === c) rows.push(X[i]);
      const cnt = rows.length || 1;
      const mu = new Array(m).fill(0), va = new Array(m).fill(0);
      rows.forEach((r) => { for (let j = 0; j < m; j++) mu[j] += r[j] / cnt; });
      rows.forEach((r) => { for (let j = 0; j < m; j++) va[j] += ((r[j] - mu[j]) * (r[j] - mu[j])) / cnt; });
      const variance = va.map((v) => v + eps);
      // Everything that doesn't depend on the row is added up once here.
      const constant = Math.log((rows.length || 1e-9) / n) + variance.reduce((a, v) => a - 0.5 * Math.log(2 * Math.PI * v), 0);
      return { mu, va: variance, constant };
    });
  }
  predict(X) {
    const [s0, s1] = this.stats;
    return X.map((row) => {
      let l0 = s0.constant, l1 = s1.constant;
      for (let j = 0; j < row.length; j++) {
        const d0 = row[j] - s0.mu[j], d1 = row[j] - s1.mu[j];
        l0 -= (d0 * d0) / (2 * s0.va[j]);
        l1 -= (d1 * d1) / (2 * s1.va[j]);
      }
      return l1 > l0 ? 1 : 0;
    });
  }
  // How far apart the two classes sit on each feature, measured in units of that feature's spread.
  importances(featureNames) {
    const [s0, s1] = this.stats;
    const sep = featureNames.map((_, j) => Math.abs(s1.mu[j] - s0.mu[j]) / Math.sqrt((s0.va[j] + s1.va[j]) / 2));
    const sum = sep.reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, j) => ({ name, value: sep[j] / sum }));
  }
}

/**
 * k-Nearest Neighbors: to classify a row, find the k most similar training rows (smallest Euclidean distance) and
 * let them vote. Expects features already on a similar scale — the cleaning pipeline's Scaling step guarantees that.
 */
export class KNN {
  constructor(k) { this.k = k || 5; }
  fit(X, y) { this.X = X; this.y = y; }
  predict(Q) {
    const n = this.X.length, m = this.X[0].length, k = Math.min(this.k, n);
    return Q.map((q) => {
      // Keep only the k closest seen so far, in a small sorted buffer (cheaper than sorting every distance).
      const bestD = new Array(k).fill(Infinity), bestY = new Array(k).fill(0);
      for (let i = 0; i < n; i++) {
        const r = this.X[i];
        let d = 0;
        for (let j = 0; j < m; j++) { const t = r[j] - q[j]; d += t * t; if (d >= bestD[k - 1]) break; } // stop early once it can't make the top k
        if (d < bestD[k - 1]) {
          let p = k - 1;
          while (p > 0 && bestD[p - 1] > d) { bestD[p] = bestD[p - 1]; bestY[p] = bestY[p - 1]; p--; }
          bestD[p] = d; bestY[p] = this.y[i];
        }
      }
      let votes = 0; for (let i = 0; i < k; i++) votes += bestY[i];
      return votes * 2 > k ? 1 : 0;
    });
  }
}

/**
 * Extra Trees ("extremely randomized trees"): like a random forest, but instead of searching for the best cut point it
 * tries ONE random cut point per column and keeps the best of those. Much cheaper to build, and the extra randomness
 * makes the trees more different from each other, which averages out nicely.
 */
function buildExtraTree(X, y, idx, featureIdx, depth, maxDepth, minSamples, importAccum, maxFeatures) {
  const node = {};
  const n = idx.length;
  let n1 = 0;
  for (let k = 0; k < n; k++) n1 += y[idx[k]];
  const p1 = n ? n1 / n : 0;
  node.pred = p1 >= 0.5 ? 1 : 0;
  node.p1 = p1;
  if (depth >= maxDepth || n < minSamples || p1 === 0 || p1 === 1) { node.leaf = true; return node; }

  const base = giniFromCounts(n - n1, n1, n);
  const feats = pickFeatures(featureIdx, maxFeatures);
  let best = null;
  for (let fi = 0; fi < feats.length; fi++) {
    const f = feats[fi];
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < n; k++) { const v = X[idx[k]][f]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo === hi) continue;
    const th = lo + Math.random() * (hi - lo);
    let l0 = 0, l1 = 0, r0 = 0, r1 = 0;
    for (let k = 0; k < n; k++) {
      const i = idx[k];
      if (X[i][f] <= th) { if (y[i]) l1++; else l0++; } else if (y[i]) r1++; else r0++;
    }
    const nl = l0 + l1, nr = r0 + r1;
    if (!nl || !nr) continue;
    const gain = base - (nl * giniFromCounts(l0, l1, nl) + nr * giniFromCounts(r0, r1, nr)) / n;
    if (!best || gain > best.gain) best = { f, th, gain };
  }
  if (!best || best.gain <= 1e-9) { node.leaf = true; return node; }

  importAccum[best.f] = (importAccum[best.f] || 0) + best.gain * n;
  const left = [], right = [];
  for (let k = 0; k < n; k++) (X[idx[k]][best.f] <= best.th ? left : right).push(idx[k]);
  node.leaf = false; node.feature = best.f; node.threshold = best.th;
  node.left = buildExtraTree(X, y, left, featureIdx, depth + 1, maxDepth, minSamples, importAccum, maxFeatures);
  node.right = buildExtraTree(X, y, right, featureIdx, depth + 1, maxDepth, minSamples, importAccum, maxFeatures);
  return node;
}
export class ExtraTrees {
  constructor(nTrees, maxDepth, minSamples, maxFeatures) {
    this.nTrees = nTrees || 15; this.maxDepth = maxDepth || 6; this.minSamples = minSamples || 6; this.maxFeatures = maxFeatures || 0;
    this.trees = [];
  }
  fit(X, y) {
    this.trees = []; this.importAccum = {};
    const idx = X.map((_, i) => i), featureIdx = X[0].map((_, i) => i);
    for (let t = 0; t < this.nTrees; t++) {
      const acc = {};
      this.trees.push(buildExtraTree(X, y, idx, featureIdx, 0, this.maxDepth, this.minSamples, acc, this.maxFeatures)); // every tree sees all rows (no bootstrap)
      Object.entries(acc).forEach(([f, v]) => { this.importAccum[f] = (this.importAccum[f] || 0) + v; });
    }
  }
  predict(X) {
    return X.map((row) => {
      let sum = 0;
      for (let t = 0; t < this.trees.length; t++) sum += treeLeaf(this.trees[t], row).p1;
      return sum / this.trees.length >= 0.5 ? 1 : 0;
    });
  }
  importances(featureNames) {
    const total = Object.values(this.importAccum).reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

/**
 * AdaBoost (SAMME) with one-split "stumps": train a tiny tree, find the rows it got wrong, make those rows count more,
 * train the next stump on the re-weighted data, and so on. The final answer is a weighted vote of all the stumps.
 */
export class AdaBoost {
  constructor(nRounds) { this.nRounds = nRounds || 50; }
  fit(X, y) {
    const n = X.length, m = X[0].length;
    // Sort every column once up front; each round then only needs a cheap left-to-right sweep.
    const orders = [];
    for (let f = 0; f < m; f++) orders.push(X.map((_, i) => i).sort((a, b) => X[a][f] - X[b][f]));
    let w = new Array(n).fill(1 / n);
    this.stumps = [];
    this.importAccum = new Array(m).fill(0);
    const wg = (w0, w1) => { const t = w0 + w1; return t > 0 ? 1 - (w0 / t) * (w0 / t) - (w1 / t) * (w1 / t) : 0; };
    for (let round = 0; round < this.nRounds; round++) {
      let W = 0, W1 = 0;
      for (let i = 0; i < n; i++) { W += w[i]; if (y[i]) W1 += w[i]; }
      const base = wg(W - W1, W1);
      let best = null;
      for (let f = 0; f < m; f++) {
        const order = orders[f];
        let lw = 0, l1 = 0;
        for (let k = 0; k < n - 1; k++) {
          const i = order[k];
          lw += w[i]; if (y[i]) l1 += w[i];
          const v = X[i][f], vNext = X[order[k + 1]][f];
          if (v === vNext) continue;
          const rw = W - lw, r1 = W1 - l1;
          const gain = base - (lw * wg(lw - l1, l1) + rw * wg(rw - r1, r1)) / W;
          if (!best || gain > best.gain) best = { f, th: (v + vNext) / 2, gain, lc: l1 * 2 >= lw ? 1 : 0, rc: r1 * 2 >= rw ? 1 : 0 };
        }
      }
      if (!best) break;
      let err = 0;
      for (let i = 0; i < n; i++) { const pred = X[i][best.f] <= best.th ? best.lc : best.rc; if (pred !== y[i]) err += w[i]; }
      err /= W;
      if (err >= 0.5 - 1e-12) break; // no better than a coin flip: stop
      if (err <= 1e-12) { this.stumps.push({ ...best, alpha: 1 }); this.importAccum[best.f] += best.gain; break; } // a perfect stump
      const alpha = Math.log((1 - err) / err);
      this.stumps.push({ ...best, alpha });
      this.importAccum[best.f] += alpha * best.gain;
      let total = 0;
      for (let i = 0; i < n; i++) {
        const pred = X[i][best.f] <= best.th ? best.lc : best.rc;
        if (pred !== y[i]) w[i] *= Math.exp(alpha);
        total += w[i];
      }
      for (let i = 0; i < n; i++) w[i] /= total;
    }
    if (!this.stumps.length) { // nothing useful found: fall back to always predicting the more common class
      let ones = 0; for (let i = 0; i < n; i++) ones += y[i];
      this.constant = ones * 2 > n ? 1 : 0;
    }
  }
  predict(X) {
    return X.map((row) => {
      if (!this.stumps.length) return this.constant;
      let score = 0;
      for (let t = 0; t < this.stumps.length; t++) {
        const s = this.stumps[t];
        score += (row[s.f] <= s.th ? s.lc : s.rc) === 1 ? s.alpha : -s.alpha;
      }
      return score > 0 ? 1 : 0;
    });
  }
  importances(featureNames) {
    const total = this.importAccum.reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

/**
 * Gradient Boosting (histogram-based, logistic loss): build small trees one after another, each one correcting the
 * mistakes of everything built so far. To keep it fast on a modest laptop, every column is first sorted into at most
 * 32 "bins", so finding the best cut is a quick pass over bin totals instead of a full sort.
 */
function makeBinEdges(values, maxBins) {
  const v = Float64Array.from(values).sort();
  const n = v.length;
  const cutPos = []; // positions where the sorted value changes (a possible cut sits just before each)
  for (let j = 1; j < n; j++) if (v[j - 1] !== v[j]) cutPos.push(j);
  if (cutPos.length <= maxBins - 1) return cutPos.map((j) => (v[j - 1] + v[j]) / 2); // few distinct values: one cut between each
  const edges = [];
  let last = -1;
  for (let q = 1; q < maxBins; q++) { // otherwise aim for roughly equal numbers of rows per bin
    const target = (q * n) / maxBins;
    let lo = 0, hi = cutPos.length - 1, found = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (cutPos[mid] >= target) { found = mid; hi = mid - 1; } else lo = mid + 1; }
    if (found !== -1 && found !== last) { const j = cutPos[found]; edges.push((v[j - 1] + v[j]) / 2); last = found; }
  }
  return edges;
}
function binIndex(edges, x) { // number of edges below x, via binary search
  let lo = 0, hi = edges.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (x > edges[mid]) lo = mid + 1; else hi = mid; }
  return lo;
}
export class GradientBoosting {
  constructor(rounds, learningRate, maxDepth) {
    this.rounds = rounds || 60; this.lr = learningRate || 0.1; this.maxDepth = maxDepth || 3;
  }
  fit(X, y) {
    const n = X.length, m = X[0].length, MAX_BINS = 32, LAMBDA = 1, MIN_LEAF = 3;
    const edges = [], bins = [];
    for (let f = 0; f < m; f++) {
      const col = new Array(n); for (let i = 0; i < n; i++) col[i] = X[i][f];
      const e = makeBinEdges(col, MAX_BINS);
      const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = binIndex(e, col[i]);
      edges.push(e); bins.push(b);
    }
    let pos = 0; for (let i = 0; i < n; i++) pos += y[i];
    const p0 = Math.min(1 - 1e-6, Math.max(1e-6, pos / n));
    this.base = Math.log(p0 / (1 - p0));
    const F = new Float64Array(n).fill(this.base), g = new Float64Array(n), h = new Float64Array(n);
    this.trees = [];
    this.importAccum = new Array(m).fill(0);
    const hg = new Float64Array(MAX_BINS), hh = new Float64Array(MAX_BINS), hc = new Float64Array(MAX_BINS);

    const grow = (idx, depth) => {
      let G = 0, H = 0;
      for (let k = 0; k < idx.length; k++) { G += g[idx[k]]; H += h[idx[k]]; }
      const leaf = { leaf: true, value: (-G / (H + LAMBDA)) * this.lr };
      if (depth >= this.maxDepth || idx.length < 2 * MIN_LEAF) return leaf;
      const parentScore = (G * G) / (H + LAMBDA);
      let best = null;
      for (let f = 0; f < m; f++) {
        const nb = edges[f].length + 1;
        if (nb < 2) continue;
        hg.fill(0, 0, nb); hh.fill(0, 0, nb); hc.fill(0, 0, nb);
        const bf = bins[f];
        for (let k = 0; k < idx.length; k++) { const i = idx[k], b = bf[i]; hg[b] += g[i]; hh[b] += h[i]; hc[b]++; }
        let GL = 0, HL = 0, CL = 0;
        for (let b = 0; b < nb - 1; b++) {
          GL += hg[b]; HL += hh[b]; CL += hc[b];
          const CR = idx.length - CL;
          if (CL < MIN_LEAF || CR < MIN_LEAF) continue;
          const GR = G - GL, HR = H - HL;
          const gain = (GL * GL) / (HL + LAMBDA) + (GR * GR) / (HR + LAMBDA) - parentScore;
          if (!best || gain > best.gain) best = { f, b, gain };
        }
      }
      if (!best || best.gain <= 1e-7) return leaf;
      this.importAccum[best.f] += best.gain;
      const left = [], right = [], bf = bins[best.f];
      for (let k = 0; k < idx.length; k++) (bf[idx[k]] <= best.b ? left : right).push(idx[k]);
      return { leaf: false, f: best.f, b: best.b, th: edges[best.f][best.b], left: grow(left, depth + 1), right: grow(right, depth + 1) };
    };
    const all = X.map((_, i) => i);
    for (let r = 0; r < this.rounds; r++) {
      for (let i = 0; i < n; i++) { const p = 1 / (1 + Math.exp(-F[i])); g[i] = p - y[i]; h[i] = p * (1 - p); }
      const tree = grow(all, 0);
      this.trees.push(tree);
      for (let i = 0; i < n; i++) { // update every row's running score with this tree's answer
        let node = tree;
        while (!node.leaf) node = bins[node.f][i] <= node.b ? node.left : node.right;
        F[i] += node.value;
      }
    }
  }
  predict(X) {
    return X.map((row) => {
      let score = this.base;
      for (let t = 0; t < this.trees.length; t++) {
        let node = this.trees[t];
        while (!node.leaf) node = row[node.f] <= node.th ? node.left : node.right;
        score += node.value;
      }
      return score >= 0 ? 1 : 0;
    });
  }
  importances(featureNames) {
    const total = this.importAccum.reduce((a, b) => a + b, 0) || 1;
    return featureNames.map((name, i) => ({ name, value: (this.importAccum[i] || 0) / total }));
  }
}

/**
 * SVM with an RBF (curved) kernel. It finds the boundary with the widest possible margin between the two classes, using
 * only the "support vector" rows closest to that boundary. Solved with the same SMO method as LIBSVM / scikit-learn
 * (C = 1, gamma = 1 / (columns x variance), stop tolerance 1e-3), so results line up with scikit-learn's SVC.
 */
export class SVM {
  constructor(C) { this.C = C || 1; }
  fit(X, y) {
    const n = X.length, m = X[0].length, C = this.C, EPS = 1e-3, TAU = 1e-12, MAX_ITER = 60000;
    let sum = 0, sum2 = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const v = X[i][j]; sum += v; sum2 += v * v; }
    const mean = sum / (n * m), varAll = sum2 / (n * m) - mean * mean;
    this.gamma = 1 / (m * (varAll > 0 ? varAll : 1));
    const yy = new Int8Array(n); for (let i = 0; i < n; i++) yy[i] = y[i] ? 1 : -1;

    // Kernel matrix K[i][j] = exp(-gamma * |xi - xj|^2), built once from squared norms and dot products.
    const sq = new Float64Array(n);
    for (let i = 0; i < n; i++) { let t = 0; for (let j = 0; j < m; j++) t += X[i][j] * X[i][j]; sq[i] = t; }
    const K = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      K[i * n + i] = 1;
      for (let k = i + 1; k < n; k++) {
        let d = 0; for (let j = 0; j < m; j++) d += X[i][j] * X[k][j];
        const v = Math.exp(-this.gamma * Math.max(0, sq[i] + sq[k] - 2 * d));
        K[i * n + k] = v; K[k * n + i] = v;
      }
    }

    const alpha = new Float64Array(n), G = new Float64Array(n).fill(-1);
    const upper = (t) => alpha[t] >= C, lower = (t) => alpha[t] <= 0;
    for (let iter = 0; iter < MAX_ITER; iter++) {
      // Pick the most-violating row i, then the partner j that improves the objective the most (second-order choice).
      let Gmax = -Infinity, i = -1;
      for (let t = 0; t < n; t++) {
        if (yy[t] === 1) { if (!upper(t) && -G[t] >= Gmax) { Gmax = -G[t]; i = t; } }
        else if (!lower(t) && G[t] >= Gmax) { Gmax = G[t]; i = t; }
      }
      let Gmax2 = -Infinity, j = -1, best = Infinity;
      for (let t = 0; t < n; t++) {
        if (yy[t] === 1) {
          if (!lower(t)) {
            const gd = Gmax + G[t];
            if (G[t] >= Gmax2) Gmax2 = G[t];
            if (gd > 0) { let q = 2 - 2 * K[i * n + t]; if (q <= 0) q = TAU; const od = -(gd * gd) / q; if (od <= best) { best = od; j = t; } }
          }
        } else if (!upper(t)) {
          const gd = Gmax - G[t];
          if (-G[t] >= Gmax2) Gmax2 = -G[t];
          if (gd > 0) { let q = 2 - 2 * K[i * n + t]; if (q <= 0) q = TAU; const od = -(gd * gd) / q; if (od <= best) { best = od; j = t; } }
        }
      }
      if (i === -1 || j === -1 || Gmax + Gmax2 < EPS) break;

      const oi = alpha[i], oj = alpha[j];
      let quad = 2 - 2 * K[i * n + j]; if (quad <= 0) quad = TAU;
      if (yy[i] !== yy[j]) {
        const delta = (-G[i] - G[j]) / quad, diff = alpha[i] - alpha[j];
        alpha[i] += delta; alpha[j] += delta;
        if (diff > 0) { if (alpha[j] < 0) { alpha[j] = 0; alpha[i] = diff; } } else if (alpha[i] < 0) { alpha[i] = 0; alpha[j] = -diff; }
        if (diff > 0) { if (alpha[i] > C) { alpha[i] = C; alpha[j] = C - diff; } } else if (alpha[j] > C) { alpha[j] = C; alpha[i] = C + diff; }
      } else {
        const delta = (G[i] - G[j]) / quad, tot = alpha[i] + alpha[j];
        alpha[i] -= delta; alpha[j] += delta;
        if (tot > C) { if (alpha[i] > C) { alpha[i] = C; alpha[j] = tot - C; } } else if (alpha[j] < 0) { alpha[j] = 0; alpha[i] = tot; }
        if (tot > C) { if (alpha[j] > C) { alpha[j] = C; alpha[i] = tot - C; } } else if (alpha[i] < 0) { alpha[i] = 0; alpha[j] = tot; }
      }
      const di = alpha[i] - oi, dj = alpha[j] - oj;
      const ci = yy[i] * di, cj = yy[j] * dj;
      for (let t = 0; t < n; t++) G[t] += yy[t] * (K[i * n + t] * ci + K[j * n + t] * cj);
    }

    // Bias: average over the rows sitting exactly on the margin (or the midpoint of the bounds if there are none).
    let free = 0, sumFree = 0, ub = Infinity, lb = -Infinity;
    for (let t = 0; t < n; t++) {
      const yG = yy[t] * G[t];
      if (upper(t)) { if (yy[t] === -1) ub = Math.min(ub, yG); else lb = Math.max(lb, yG); }
      else if (lower(t)) { if (yy[t] === 1) ub = Math.min(ub, yG); else lb = Math.max(lb, yG); }
      else { free++; sumFree += yG; }
    }
    this.rho = free > 0 ? sumFree / free : (ub + lb) / 2;
    this.sv = []; this.coef = [];
    for (let t = 0; t < n; t++) if (alpha[t] > 1e-10) { this.sv.push(X[t]); this.coef.push(alpha[t] * yy[t]); }
  }
  predict(Q) {
    const g = this.gamma, m = this.sv.length ? this.sv[0].length : 0;
    return Q.map((q) => {
      let f = -this.rho;
      for (let s = 0; s < this.sv.length; s++) {
        const r = this.sv[s]; let d = 0;
        for (let j = 0; j < m; j++) { const t = r[j] - q[j]; d += t * t; }
        f += this.coef[s] * Math.exp(-g * d);
      }
      return f > 0 ? 1 : 0;
    });
  }
}

/**
 * Small neural network: one hidden layer of 8 ReLU units feeding a sigmoid output, trained on the whole dataset at once
 * with the Adam optimizer. Kept deliberately small so it trains in a moment on a modest laptop.
 */
export class NeuralNet {
  constructor(hidden, epochs, lr, alpha) { this.h = hidden || 8; this.epochs = epochs || 120; this.lr = lr || 0.05; this.alpha = alpha === undefined ? 1 : alpha; } // alpha = L2 penalty; 1 worked best on small/noisy data in testing
  fit(X, y) {
    const n = X.length, m = X[0].length, h = this.h, alpha = this.alpha;
    const bound1 = Math.sqrt(6 / (m + h)), bound2 = Math.sqrt(6 / (h + 1)); // Glorot-uniform start, like scikit-learn
    const W1 = new Float64Array(m * h).map(() => (Math.random() * 2 - 1) * bound1), b1 = new Float64Array(h);
    const W2 = new Float64Array(h).map(() => (Math.random() * 2 - 1) * bound2); let b2 = 0;
    const mW1 = new Float64Array(m * h), vW1 = new Float64Array(m * h), mb1 = new Float64Array(h), vb1 = new Float64Array(h);
    const mW2 = new Float64Array(h), vW2 = new Float64Array(h); let mb2 = 0, vb2 = 0;
    const gW1 = new Float64Array(m * h), gb1 = new Float64Array(h), gW2 = new Float64Array(h);
    const z = new Float64Array(h), B1 = 0.9, B2 = 0.999, E = 1e-8;
    for (let ep = 1; ep <= this.epochs; ep++) {
      gW1.fill(0); gb1.fill(0); gW2.fill(0); let gb2 = 0;
      for (let i = 0; i < n; i++) {
        const row = X[i];
        let out = b2;
        for (let k = 0; k < h; k++) { let t = b1[k]; for (let j = 0; j < m; j++) t += row[j] * W1[j * h + k]; z[k] = t > 0 ? t : 0; out += z[k] * W2[k]; }
        const dOut = 1 / (1 + Math.exp(-out)) - y[i];
        gb2 += dOut;
        for (let k = 0; k < h; k++) {
          gW2[k] += z[k] * dOut;
          if (z[k] > 0) { const dz = dOut * W2[k]; gb1[k] += dz; for (let j = 0; j < m; j++) gW1[j * h + k] += row[j] * dz; }
        }
      }
      const c1 = 1 - Math.pow(B1, ep), c2 = 1 - Math.pow(B2, ep);
      const step = (w, g, mm, vv, idx, reg) => {
        const gr = g / n + (reg ? (alpha * w) / n : 0);
        mm[idx] = B1 * mm[idx] + (1 - B1) * gr; vv[idx] = B2 * vv[idx] + (1 - B2) * gr * gr;
        return w - (this.lr * (mm[idx] / c1)) / (Math.sqrt(vv[idx] / c2) + E);
      };
      for (let q = 0; q < m * h; q++) W1[q] = step(W1[q], gW1[q], mW1, vW1, q, true);
      for (let k = 0; k < h; k++) { b1[k] = step(b1[k], gb1[k], mb1, vb1, k, false); W2[k] = step(W2[k], gW2[k], mW2, vW2, k, true); }
      const gr = gb2 / n; mb2 = B1 * mb2 + (1 - B1) * gr; vb2 = B2 * vb2 + (1 - B2) * gr * gr;
      b2 -= (this.lr * (mb2 / c1)) / (Math.sqrt(vb2 / c2) + E);
    }
    this.W1 = W1; this.b1 = b1; this.W2 = W2; this.b2 = b2; this.m = m;
  }
  predict(Q) {
    const h = this.h, m = this.m;
    return Q.map((row) => {
      let out = this.b2;
      for (let k = 0; k < h; k++) { let t = this.b1[k]; for (let j = 0; j < m; j++) t += row[j] * this.W1[j * h + k]; if (t > 0) out += t * this.W2[k]; }
      return out >= 0 ? 1 : 0;
    });
  }
}

// For models with no built-in importances (k-NN): shuffle one feature at a time on held-out rows and see how much
// accuracy drops. A big drop means the model leaned on that feature. Uses up to 150 rows from the first CV fold.
function permutationImportances(build, X, y, folds, featureNames) {
  const held = new Set(folds[0]);
  const Xtr = [], ytr = [];
  for (let i = 0; i < X.length; i++) if (!held.has(i)) { Xtr.push(X[i]); ytr.push(y[i]); }
  const model = build(); model.fit(Xtr, ytr);
  const idx = folds[0].slice(0, 150);
  const Xte = idx.map((i) => X[i]), yte = idx.map((i) => y[i]);
  const acc = (p) => p.reduce((a, v, i) => a + (v === yte[i] ? 1 : 0), 0) / (yte.length || 1);
  const base = acc(model.predict(Xte));
  const repeats = featureNames.length <= 12 ? 3 : 1;
  const drops = featureNames.map((_, j) => {
    let total = 0;
    for (let r = 0; r < repeats; r++) {
      const col = shuffle(Xte.map((row) => row[j]));
      const Xp = Xte.map((row, i) => { const c = row.slice(); c[j] = col[i]; return c; });
      total += base - acc(model.predict(Xp));
    }
    return Math.max(0, total / repeats);
  });
  const sum = drops.reduce((a, b) => a + b, 0) || 1;
  return featureNames.map((name, j) => ({ name, value: drops[j] / sum }));
}

// Every model the app can train. `QUICK_MODELS` is the light default; pass { models: ALL_MODELS } to trainAll() for the full set.
export const MODEL_CATALOG = [
  { name: 'Logistic Regression', build: (nFeatures) => new LogisticRegression(nFeatures, 0.5, 500) },
  { name: 'Decision Tree', build: () => new DecisionTree(5, 6) },
  { name: 'Random Forest', build: () => new RandomForest(9, 4, 6) },
  { name: 'Naive Bayes', build: () => new GaussianNB() },
  { name: 'k-Nearest Neighbors', build: () => new KNN(5) },
  { name: 'Extra Trees', build: () => new ExtraTrees(15, 6, 6) },
  { name: 'AdaBoost', build: () => new AdaBoost(50) },
  { name: 'Gradient Boosting', build: () => new GradientBoosting(60, 0.1, 3) },
  { name: 'SVM (RBF)', build: () => new SVM(1) },
  { name: 'Neural Network', build: () => new NeuralNet(8, 120, 0.05, 1) },
];
export const ALL_MODELS = MODEL_CATALOG.map((c) => c.name);
export const QUICK_MODELS = ['Logistic Regression', 'Decision Tree', 'Random Forest', 'Naive Bayes', 'k-Nearest Neighbors'];

/**
 * Runs the full training pipeline (prep -> cross-validate the chosen models -> pick best),
 * calling logFn(message, done) and progressFn(pct) as it goes so the UI can show
 * a live log + progress ring.
 *
 * Metrics now come from stratified k-fold cross-validation instead of one random 80/20 split:
 * every row is predicted by a model that never saw it, so the numbers use ALL rows (not ~20% of them)
 * and no longer swing wildly between runs on small datasets. The importances come from a final model
 * fitted on every row.
 */
export async function trainAll(data, columns, targetColumn, logFn, progressFn, options) {
  const built = buildTrainingMatrix(data, columns, targetColumn);
  if (built.error) throw new Error(built.error);
  const { X, y, featureCols, classes, sampled, totalRows } = built;

  logFn(`Dataset prepared — ${totalRows} rows${sampled ? ' (sampled for speed)' : ''}`, true);
  await sleep(250); progressFn(12);

  const positives = y.reduce((a, b) => a + b, 0);
  const k = Math.max(2, Math.min(5, positives, totalRows - positives));
  const folds = stratifiedFolds(y, k);
  logFn(`Evaluating with ${k}-fold stratified cross-validation — every row is tested once by a model that never saw it`, true);
  await sleep(250); progressFn(24);

  const wanted = new Set((options && options.models && options.models.length ? options.models : QUICK_MODELS));
  const runs = MODEL_CATALOG.filter((c) => wanted.has(c.name)).map((c) => ({ name: c.name, build: () => c.build(featureCols.length) }));
  if (!runs.length) throw new Error('No models selected.');
  const results = [];
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    logFn(`Training ${r.name}…`, false);
    await sleep(60);
    const pred = crossValPredict(r.build, X, y, folds);
    const metrics = evaluate(pred, y);
    const finalModel = r.build();
    finalModel.fit(X, y);
    // k-NN has no built-in importances, so it gets a permutation importance measured on held-out rows.
    const importances = (typeof finalModel.importances === 'function'
      ? finalModel.importances(featureCols)
      : permutationImportances(r.build, X, y, folds, featureCols)
    ).sort((a, b) => b.value - a.value);
    results.push({ name: r.name, metrics, importances });
    logFn(`${r.name} complete — ${(metrics.accuracy * 100).toFixed(1)}% accuracy`, true);
    progressFn(24 + Math.round(((i + 1) / runs.length) * 64));
    await sleep(70);
  }
  // Most accurate wins; if accuracies are tied, the better F1 wins (so a model that actually finds the rare class beats one that doesn't).
  results.sort((a, b) => (b.metrics.accuracy - a.metrics.accuracy) || (b.metrics.f1 - a.metrics.f1));
  logFn(`Best model selected: ${results[0].name}`, true);
  progressFn(100);
  return { results, bestModel: results[0], featureCols, classes, trainedOnRows: totalRows };
}

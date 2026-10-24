import { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../state/store';
import { trainAll, QUICK_MODELS, ALL_MODELS } from '../../lib/ml';
import { analysisRequestsApi } from '../../lib/api';
import { useAi } from '../../lib/useAi';
import { IconEmptyBox, IconCheck, IconClock, IconSparkle, IconLock } from '../Icons';
import AnimatedNumber from '../AnimatedNumber';
import AnimatedBar from '../AnimatedBar';

const MODEL_INFO = {
  'Logistic Regression': { desc: 'A fast, interpretable linear classifier — good baseline for most tabular problems.', reason: 'Trained with gradient descent directly in your browser on the standardized features.' },
  'Decision Tree': { desc: 'A single interpretable tree that splits on the features with the most predictive power.', reason: 'Built with a Gini-impurity CART algorithm, capped at depth 5 to avoid overfitting.' },
  'Random Forest': { desc: 'An ensemble of decision trees voting together — often one of the most accurate models on tabular data.', reason: 'Bags 9 trees on bootstrapped samples of your training rows and averages their probabilities.' },
  'Naive Bayes': { desc: 'A fast probability-based model — it learns how each column looks for each outcome, then picks the outcome that fits a row best.', reason: 'Fits a bell curve per column and outcome, treating columns as independent. Works well even on small datasets.' },
  'k-Nearest Neighbors': { desc: 'Classifies a row by finding the 5 most similar rows in your data and letting them vote.', reason: 'No training step — each row is compared with its closest neighbors on the standardized columns.' },
  'Extra Trees': { desc: 'Like a random forest, but each split uses a random cut point — faster to build and often just as accurate.', reason: 'Averages 15 trees whose cut points are chosen at random, which makes the trees differ from one another.' },
  'AdaBoost': { desc: 'Builds many tiny one-question trees, each one focusing harder on the rows the last ones got wrong.', reason: 'Re-weights the training rows after every round, then takes a weighted vote of 50 one-split trees.' },
  'Gradient Boosting': { desc: 'Builds small trees one after another, each correcting the mistakes of all the trees before it — often the strongest on tabular data.', reason: 'Adds 60 shallow trees step by step, using fast binned splits so it stays quick on a modest laptop.' },
  'SVM (RBF)': { desc: 'Finds the widest-margin curved boundary between the two outcomes, using only the rows closest to that boundary.', reason: 'A kernel SVM (C = 1) solved with the same method as scikit-learn, on the standardized columns.' },
  'Neural Network': { desc: 'A small neural network that learns combinations of columns through a hidden layer of 8 units.', reason: 'One hidden layer trained with the Adam optimizer and light regularization, kept small so it trains in moments.' },
};

// Determines whether the current user is actually allowed to train right now.
// Solo accounts always are (once cleaning is done). Team accounts additionally
// need: dataset saved -> certified by an admin -> analysis request approved.
function useAnalysisGate() {
  const { state } = useApp();
  const [status, setStatus] = useState('loading'); // loading | solo | unsaved | uncertified | none | pending | approved | rejected
  const [request, setRequest] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (state.accountType === 'solo') { setStatus('solo'); return; }
    if (!state.savedDatasetId) { setStatus('unsaved'); return; }
    if (state.datasetCertification.status !== 'certified') { setStatus('uncertified'); return; }

    setStatus('loading');
    let cancelled = false;
    analysisRequestsApi.mine()
      .then(({ requests }) => {
        if (cancelled) return;
        const mine = requests.find((r) => r.datasetId === state.savedDatasetId);
        setRequest(mine || null);
        setStatus(mine ? mine.status : 'none');
      })
      .catch(() => { if (!cancelled) setStatus('none'); });
    return () => { cancelled = true; };
  }, [state.accountType, state.savedDatasetId, state.datasetCertification.status, refreshKey]);

  return { status, request, refetch: () => setRefreshKey((k) => k + 1) };
}

function AnalysisGateNotice({ status, request, refetch }) {
  const { state, toast } = useApp();
  const [submitting, setSubmitting] = useState(false);

  if (status === 'unsaved') return <Empty text="Save your cleaned dataset from Datasets → Cleaning before requesting analysis." />;

  if (status === 'uncertified') {
    const certStatus = state.datasetCertification.status;
    if (certStatus === 'pending') return <Empty text="This dataset is awaiting admin certification. You'll be able to request analysis once it's approved." />;
    if (certStatus === 'rejected') return <Empty text={`This dataset was rejected: ${state.datasetCertification.rejectionReason || 'no reason given'}. Fix the issues and resubmit from Datasets → Cleaning.`} />;
    return <Empty text="Submit this dataset for certification from Datasets → Cleaning before requesting analysis." />;
  }

  if (status === 'loading') return <Empty text="Checking analysis request status…" />;

  if (status === 'none') {
    const submit = async () => {
      setSubmitting(true);
      try {
        const tpl = state.templates.find((t) => t.id === state.selectedTemplateId);
        await analysisRequestsApi.create({ datasetId: state.savedDatasetId, templateId: tpl?.id || null, templateName: tpl?.name || null });
        toast('Analysis request submitted — an admin will review it shortly.');
        refetch();
      } catch (err) {
        toast(err.message || 'Could not submit analysis request.');
      } finally {
        setSubmitting(false);
      }
    };
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox />
        <h3>Ready to request analysis</h3>
        <p>Your dataset is certified. Submit a request so an admin can unlock model training.</p>
        <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={submitting} onClick={submit}>
          {submitting ? 'Submitting…' : 'Request Analysis'}
        </button>
      </div></div>
    );
  }

  if (status === 'pending') return <Empty text="Your analysis request is awaiting admin approval." />;
  if (status === 'rejected') return <Empty text={`Your analysis request was rejected: ${request?.rejectionReason || 'no reason given'}.`} />;

  return null; // 'approved' — caller renders the normal tab content
}

export default function Analyses({ sub, goSub }) {
  const tab = sub || 'models';
  const gate = useAnalysisGate();
  return (
    <div>
      <div className="tabs">
        <button className={'tab-btn' + (tab === 'models' ? ' active' : '')} onClick={() => goSub('models')}>Models</button>
        <button className={'tab-btn' + (tab === 'training' ? ' active' : '')} onClick={() => goSub('training')}>Training</button>
        <button className={'tab-btn' + (tab === 'results' ? ' active' : '')} onClick={() => goSub('results')}>Results</button>
        <button className={'tab-btn' + (tab === 'explain' ? ' active' : '')} onClick={() => goSub('explain')}>Explainability</button>
        <button className={'tab-btn' + (tab === 'insights' ? ' active' : '')} onClick={() => goSub('insights')}>AI Insights</button>
      </div>
      {tab === 'models' && <ModelsTab goSub={goSub} gate={gate} />}
      {tab === 'training' && <TrainingTab goSub={goSub} gate={gate} />}
      {tab === 'results' && <ResultsTab goSub={goSub} />}
      {tab === 'explain' && <ExplainTab />}
      {tab === 'insights' && <InsightsTab />}
    </div>
  );
}

function Empty({ text }) {
  return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>Nothing to show yet</h3><p>{text}</p></div></div>;
}

function ModelsTab({ goSub, gate }) {
  const { isReady, hasData, isFree } = useApp();
  if (!hasData()) return <Empty text="Upload a CSV from Datasets → Upload before training a model." />;
  if (!isReady()) return <Empty text="Finish the Cleaning pipeline (Datasets → Cleaning) and mark the dataset ready before training." />;
  if (gate.status !== 'solo' && gate.status !== 'approved') return <AnalysisGateNotice {...gate} />;

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Choose an approach</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>Datanova trains your chosen set of models — Quick (5) or Full (10), picked on the Training tab — and automatically picks the most accurate one on your data.</div>
      <div className="grid grid-3">
        {Object.entries(MODEL_INFO).map(([name, info], i) => {
          const isQuick = QUICK_MODELS.includes(name);
          const lockedForFree = !isQuick && isFree();
          return (
            <div className={'model-card' + (i === 2 ? ' recommended' : '')} key={name} style={lockedForFree ? { opacity: 0.85 } : {}}>
              {i === 2 && <span className="model-badge pill pill-gradient">Recommended</span>}
              {!isQuick && (
                <span className={'model-badge pill ' + (lockedForFree ? 'pill-amber' : 'pill-neutral')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {lockedForFree ? <><IconLock style={{ width: 11, height: 11 }} /> Pro Plan</> : 'Full set'}
                </span>
              )}
              <div className="model-icon"><IconSparkle /></div>
              <div className="model-name">{name}</div>
              <div className="model-desc">{info.desc}</div>
              <div className="reason-box"><b>Why:</b> {info.reason}</div>
            </div>
          );
        })}
      </div>
      <button className="btn btn-primary btn-lg" style={{ marginTop: 'var(--sp-3)' }} onClick={() => goSub('training')}>Start Training</button>
    </div>
  );
}

function TrainingTab({ goSub, gate }) {
  const { state, dispatch, isReady, hasData, isFree, toast } = useApp();
  const [error, setError] = useState(null);
  // Small files can afford every model; large ones default to the faster set (the person can still switch).
  const [mode, setMode] = useState(() => (state.data.length <= 600 && !isFree() ? 'full' : 'quick'));

  const start = async () => {
    if (mode === 'full' && isFree()) {
      toast('Full 10-model suite is a Pro feature. Upgrade your plan to train all 10 models.');
      return;
    }
    setError(null);
    dispatch({ type: 'TRAINING_START' });
    const logFn = (text, done) => dispatch({ type: 'TRAINING_LOG', entry: { text, done, id: Math.random().toString(36) } });
    const progressFn = (pct) => dispatch({ type: 'TRAINING_PROGRESS', pct });
    try {
      const result = await trainAll(state.data, state.columns, state.targetColumn, logFn, progressFn, { models: mode === 'full' ? ALL_MODELS : QUICK_MODELS });
      dispatch({ type: 'TRAINING_DONE', payload: result });
      dispatch({ type: 'LOG_ACTIVITY', text: `Training complete — best model ${result.bestModel.name} at ${(result.bestModel.metrics.accuracy * 100).toFixed(1)}% accuracy` });
      setTimeout(() => goSub('results'), 400);
    } catch (e) {
      setError(e.message);
      dispatch({ type: 'TRAINING_PROGRESS', pct: 0 });
      toast(e.message);
    }
  };

  if (!hasData()) return <Empty text="Upload a CSV before starting training." />;
  if (!isReady()) return <Empty text="Finish the Cleaning pipeline before training." />;
  // Guards direct navigation to this tab too, so a team account can't jump straight to Training without approval.
  if (gate.status !== 'solo' && gate.status !== 'approved') return <AnalysisGateNotice {...gate} />;

  const { running, progress, log } = state.training;
  const circumference = 2 * Math.PI * 78;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <div className="train-shell">
      <div className="train-ring-wrap">
        <svg width="180" height="180" viewBox="0 0 180 180">
          <circle cx="90" cy="90" r="78" fill="none" stroke="var(--bg-sunk)" strokeWidth="10" />
          <circle cx="90" cy="90" r="78" fill="none" stroke="url(#ringGrad)" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 90 90)" style={{ transition: 'stroke-dashoffset .3s ease' }} />
          <defs><linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#0F9C8F" /><stop offset="100%" stopColor="#22D3EE" /></linearGradient></defs>
        </svg>
        <div className="train-pct">
          <div className="train-pct-num"><AnimatedNumber value={progress} suffix="%" duration={300} /></div>
          <div className="train-pct-label">{running ? 'Training' : (progress === 100 ? 'Done' : 'Idle')}</div>
        </div>
      </div>
      <div className="train-title">{running ? 'Training your models…' : (progress === 100 ? 'Training complete' : 'Ready to train')}</div>
      <div className="train-sub">{mode === 'full' ? 'Ten' : 'Five'} classifiers are trained entirely in your browser — no data ever leaves this session.</div>

      {!running && (
        <div style={{ margin: '4px 0 18px' }}>
          <div className="role-pills" style={{ maxWidth: 400, margin: '0 auto 8px' }}>
            <button type="button" className={'role-pill' + (mode === 'quick' ? ' active' : '')} onClick={() => setMode('quick')}>Quick · 5 models</button>
            <button
              type="button"
              className={'role-pill' + (mode === 'full' ? ' active' : '')}
              onClick={() => {
                if (isFree()) {
                  toast('Full 10-model suite is a Pro feature. Upgrade to Pro to train advanced models.');
                  return;
                }
                setMode('full');
              }}
              style={isFree() ? { opacity: 0.8 } : {}}
            >
              {isFree() && <IconLock style={{ width: 12, height: 12, marginRight: 4, verticalAlign: 'middle', stroke: 'currentColor' }} />}
              Full · 10 models {isFree() && '(Pro)'}
            </button>
          </div>
          <div className="section-sub" style={{ textAlign: 'center' }}>
            {mode === 'quick' ? 'Fastest — standard 5 models included on all tiers.' : 'Adds boosting, SVM, Extra Trees and a neural network (Pro / Enterprise).'}
          </div>
        </div>
      )}

      {!running && progress !== 100 && (
        <button className="btn btn-primary btn-lg" onClick={start}>Begin Training</button>
      )}
      {progress === 100 && !running && (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={() => goSub('results')}>View Results</button>
          <button className="btn btn-secondary" onClick={start}>Train again with this set</button>
        </div>
      )}

      {log.length > 0 && (
        <div className="log-card" style={{ marginTop: 24 }}>
          <div className="log-head"><span className="live-dot2" />Training Log</div>
          {log.map((l) => (
            <div className={'log-line ' + (l.done ? 'ok' : 'pending')} key={l.id}>
              {l.done ? <IconCheck /> : <IconClock />} {l.text}
            </div>
          ))}
        </div>
      )}
      {error && <div className="target-warn" style={{ marginTop: 16 }}>{error}</div>}
    </div>
  );
}

function ResultsTab({ goSub }) {
  const { state, hasModel } = useApp();
  if (!hasModel()) return <Empty text="Train your models from the Training tab to see results here." />;
  const best = state.bestModel;
  const maxAcc = Math.max(...state.trainedModels.map((m) => m.metrics.accuracy), 0.0001);

  return (
    <div>
      <div className="result-hero">
        <div>
          <div className="result-hero-label">Best Model</div>
          <div className="result-hero-name">{best.name}</div>
          <div className="result-hero-tag">Trained on {state.trainedOnRows.toLocaleString()} rows · target: {state.targetColumn}</div>
        </div>
        <div className="result-hero-score">
          <div className="result-hero-num"><AnimatedNumber value={best.metrics.accuracy * 100} decimals={1} suffix="%" /></div>
          <div className="result-hero-numlabel">Accuracy</div>
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card perf-card">
          <div className="perf-label">Accuracy</div>
          <div className="perf-num"><AnimatedNumber value={best.metrics.accuracy * 100} decimals={1} suffix="%" /></div>
          <AnimatedBar pct={best.metrics.accuracy * 100} trackClass="perf-track" fillClass="perf-fill" />
        </div>
        <div className="card perf-card">
          <div className="perf-label">Precision</div>
          <div className="perf-num"><AnimatedNumber value={best.metrics.precision * 100} decimals={1} suffix="%" /></div>
          <AnimatedBar pct={best.metrics.precision * 100} trackClass="perf-track" fillClass="perf-fill" />
        </div>
        <div className="card perf-card">
          <div className="perf-label">Recall</div>
          <div className="perf-num"><AnimatedNumber value={best.metrics.recall * 100} decimals={1} suffix="%" /></div>
          <AnimatedBar pct={best.metrics.recall * 100} trackClass="perf-track" fillClass="perf-fill" />
        </div>
        <div className="card perf-card">
          <div className="perf-label">F1 Score</div>
          <div className="perf-num"><AnimatedNumber value={best.metrics.f1 * 100} decimals={1} suffix="%" /></div>
          <AnimatedBar pct={best.metrics.f1 * 100} trackClass="perf-track" fillClass="perf-fill" />
        </div>
      </div>

      <div className="card explain-card">
        <div className="section-title" style={{ marginBottom: 12 }}>Model Comparison</div>
        {state.trainedModels.map((m) => (
          <div className="compare-row" key={m.name}>
            <div className="compare-name">{m.name}</div>
            <AnimatedBar pct={(m.metrics.accuracy / maxAcc) * 100} trackClass="compare-track" fillClass="compare-fill" />
            <div className="compare-val"><AnimatedNumber value={m.metrics.accuracy * 100} decimals={1} suffix="%" /></div>
          </div>
        ))}
      </div>
      <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => goSub('explain')}>See Explainability →</button>
    </div>
  );
}

function ExplainTab() {
  const { state, hasModel } = useApp();
  if (!hasModel()) return <Empty text="Train your models first to see feature importances here." />;
  const best = state.bestModel;
  const top = best.importances.slice(0, 8);
  const max = Math.max(...top.map((f) => f.value), 0.0001);

  return (
    <div>
      <div className="card explain-card">
        <div className="section-title" style={{ marginBottom: 4 }}>Feature Importance</div>
        <p>Which columns drove <b>{best.name}</b>'s predictions the most, ranked by relative contribution.</p>
        <div style={{ marginTop: 16 }}>
          {top.map((f) => (
            <div className="feat-row" key={f.name}>
              <div className="feat-name" title={f.name}>{f.name}</div>
              <AnimatedBar pct={(f.value / max) * 100} trackClass="feat-track" fillClass="feat-fill" />
              <div className="feat-pct"><AnimatedNumber value={f.value * 100} decimals={1} suffix="%" /></div>
            </div>
          ))}
        </div>
      </div>
      <div className="card explain-card">
        <div className="section-title" style={{ marginBottom: 8 }}>Why these features?</div>
        {top.slice(0, 3).map((f, i) => (
          <div className="why-item" key={f.name}>
            <div className="why-rank">{i + 1}</div>
            <div>
              <div className="why-title">{f.name}</div>
              <div className="why-sub">Contributed roughly {(f.value * 100).toFixed(1)}% of the model's total decision weight.</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function InsightsTab() {
  const { state, hasModel } = useApp();

  // Aggregates only — model metrics and column importances, no raw rows.
  const aiFacts = useMemo(() => {
    const b = state.bestModel;
    if (!b) return null;
    return {
      bestModel: b.name,
      accuracyPercent: Number((b.metrics.accuracy * 100).toFixed(1)),
      precisionPercent: Number((b.metrics.precision * 100).toFixed(1)),
      recallPercent: Number((b.metrics.recall * 100).toFixed(1)),
      f1Percent: Number((b.metrics.f1 * 100).toFixed(1)),
      predictedColumn: state.targetColumn,
      trainedOnRows: state.trainedOnRows,
      mostInfluentialColumns: (b.importances || []).slice(0, 5).map((f) => ({ name: f.name, sharePercent: Number((f.value * 100).toFixed(1)) })),
      allModels: state.trainedModels.map((m) => ({ name: m.name, accuracyPercent: Number((m.metrics.accuracy * 100).toFixed(1)) })),
    };
  }, [state.bestModel, state.trainedModels, state.targetColumn, state.trainedOnRows]);
  const ai = useAi('model-insights', aiFacts);

  if (!hasModel()) return <Empty text="Train your models first to get an AI-written summary of the results." />;
  const best = state.bestModel;
  const top3 = best.importances.slice(0, 3).map((f) => f.name);
  const aiDone = ai.status === 'done' && ai.data && ai.data.paragraph;

  return (
    <div>
      <div className="chat-card">
        <div className="chat-avatar">✨</div>
        <div className="chat-bubble">
          <div className="chat-title">
            AI Insights
            {aiDone && <span className="pill pill-neutral" style={{ marginLeft: 10, fontSize: 11 }}>Written with Gemini</span>}
            {ai.status === 'loading' && <span className="section-sub" style={{ marginLeft: 10 }}>Asking Gemini…</span>}
          </div>
          {aiDone ? (
            <p style={{ fontSize: 13.5, color: 'var(--text-soft)', lineHeight: 1.75 }}>{ai.data.paragraph}</p>
          ) : (
            <p style={{ fontSize: 13.5, color: 'var(--text-soft)', lineHeight: 1.75 }}>
              The <b>{best.name}</b> model reached <b>{(best.metrics.accuracy * 100).toFixed(1)}%</b> accuracy predicting <b>{state.targetColumn}</b>,
              trained on {state.trainedOnRows.toLocaleString()} rows. Precision came in at {(best.metrics.precision * 100).toFixed(1)}% and recall at {(best.metrics.recall * 100).toFixed(1)}%,
              giving an F1 score of {(best.metrics.f1 * 100).toFixed(1)}%. The strongest signals were {top3.join(', ')} —
              worth double-checking these columns are clean and correctly typed if you plan to act on these predictions.
              {best.metrics.precision > best.metrics.recall ? ' The model currently favors precision over recall, meaning it is more conservative about positive predictions.' : ' The model currently favors recall over precision, meaning it catches more positives at the cost of some false alarms.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

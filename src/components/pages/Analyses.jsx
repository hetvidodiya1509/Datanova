import { useState } from 'react';
import { useApp } from '../../state/store';
import { trainAll } from '../../lib/ml';
import { IconEmptyBox, IconCheck, IconClock, IconSparkle } from '../Icons';
import AnimatedNumber from '../AnimatedNumber';
import AnimatedBar from '../AnimatedBar';

const MODEL_INFO = {
  'Logistic Regression': { desc: 'A fast, interpretable linear classifier — good baseline for most tabular problems.', reason: 'Trained with gradient descent directly in your browser on the standardized features.' },
  'Decision Tree': { desc: 'A single interpretable tree that splits on the features with the most predictive power.', reason: 'Built with a Gini-impurity CART algorithm, capped at depth 5 to avoid overfitting.' },
  'Random Forest': { desc: 'An ensemble of decision trees voting together — typically the most accurate of the three.', reason: 'Bags 9 trees on bootstrapped samples of your training rows and averages their votes.' },
};

export default function Analyses({ sub, goSub }) {
  const tab = sub || 'models';
  return (
    <div>
      <div className="tabs">
        <button className={'tab-btn' + (tab === 'models' ? ' active' : '')} onClick={() => goSub('models')}>Models</button>
        <button className={'tab-btn' + (tab === 'training' ? ' active' : '')} onClick={() => goSub('training')}>Training</button>
        <button className={'tab-btn' + (tab === 'results' ? ' active' : '')} onClick={() => goSub('results')}>Results</button>
        <button className={'tab-btn' + (tab === 'explain' ? ' active' : '')} onClick={() => goSub('explain')}>Explainability</button>
        <button className={'tab-btn' + (tab === 'insights' ? ' active' : '')} onClick={() => goSub('insights')}>AI Insights</button>
      </div>
      {tab === 'models' && <ModelsTab goSub={goSub} />}
      {tab === 'training' && <TrainingTab goSub={goSub} />}
      {tab === 'results' && <ResultsTab goSub={goSub} />}
      {tab === 'explain' && <ExplainTab />}
      {tab === 'insights' && <InsightsTab />}
    </div>
  );
}

function Empty({ text }) {
  return <div className="card"><div className="empty-state"><IconEmptyBox /><h3>Nothing to show yet</h3><p>{text}</p></div></div>;
}

function ModelsTab({ goSub }) {
  const { isReady, hasData } = useApp();
  if (!hasData()) return <Empty text="Upload a CSV from Datasets → Upload before training a model." />;
  if (!isReady()) return <Empty text="Finish the Cleaning pipeline (Datasets → Cleaning) and mark the dataset ready before training." />;
  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Choose an approach</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>Datanova trains all three models and automatically picks the most accurate one on your data.</div>
      <div className="grid grid-3">
        {Object.entries(MODEL_INFO).map(([name, info], i) => (
          <div className={'model-card' + (i === 2 ? ' recommended' : '')} key={name}>
            {i === 2 && <span className="model-badge pill pill-gradient">Recommended</span>}
            <div className="model-icon"><IconSparkle /></div>
            <div className="model-name">{name}</div>
            <div className="model-desc">{info.desc}</div>
            <div className="reason-box"><b>Why:</b> {info.reason}</div>
          </div>
        ))}
      </div>
      <button className="btn btn-primary btn-lg" style={{ marginTop: 'var(--sp-3)' }} onClick={() => goSub('training')}>Start Training</button>
    </div>
  );
}

function TrainingTab({ goSub }) {
  const { state, dispatch, isReady, hasData, toast } = useApp();
  const [error, setError] = useState(null);

  const start = async () => {
    setError(null);
    dispatch({ type: 'TRAINING_START' });
    const logFn = (text, done) => dispatch({ type: 'TRAINING_LOG', entry: { text, done, id: Math.random().toString(36) } });
    const progressFn = (pct) => dispatch({ type: 'TRAINING_PROGRESS', pct });
    try {
      const result = await trainAll(state.data, state.columns, state.targetColumn, logFn, progressFn);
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
      <div className="train-sub">Three classifiers are trained entirely in your browser — no data ever leaves this session.</div>

      {!running && progress !== 100 && (
        <button className="btn btn-primary btn-lg" onClick={start}>Begin Training</button>
      )}
      {progress === 100 && !running && (
        <button className="btn btn-secondary" onClick={() => goSub('results')}>View Results</button>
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
  if (!hasModel()) return <Empty text="Train your models first to get an AI-written summary of the results." />;
  const best = state.bestModel;
  const top3 = best.importances.slice(0, 3).map((f) => f.name);

  return (
    <div>
      <div className="chat-card">
        <div className="chat-avatar">✨</div>
        <div className="chat-bubble">
          <div className="chat-title">AI Insights</div>
          <p style={{ fontSize: 13.5, color: 'var(--text-soft)', lineHeight: 1.75 }}>
            The <b>{best.name}</b> model reached <b>{(best.metrics.accuracy * 100).toFixed(1)}%</b> accuracy predicting <b>{state.targetColumn}</b>,
            trained on {state.trainedOnRows.toLocaleString()} rows. Precision came in at {(best.metrics.precision * 100).toFixed(1)}% and recall at {(best.metrics.recall * 100).toFixed(1)}%,
            giving an F1 score of {(best.metrics.f1 * 100).toFixed(1)}%. The strongest signals were {top3.join(', ')} —
            worth double-checking these columns are clean and correctly typed if you plan to act on these predictions.
            {best.metrics.precision > best.metrics.recall ? ' The model currently favors precision over recall, meaning it is more conservative about positive predictions.' : ' The model currently favors recall over precision, meaning it catches more positives at the cost of some false alarms.'}
          </p>
        </div>
      </div>
    </div>
  );
}

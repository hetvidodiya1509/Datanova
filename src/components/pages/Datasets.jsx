import { useState, useRef, useCallback } from 'react';
import Papa from 'papaparse';
import { useApp } from '../../state/store';
import { currentStats, getPreviewRows, isMissing, STEP_ORDER } from '../../lib/dataUtils';
import { IconUpload, IconFile, IconCheck, IconEmptyBox, IconSearch, IconSparkle } from '../Icons';

const STEP_META = {
  inspect: { title: 'Inspect Dataset', sub: 'Scan rows, columns and data types' },
  missing: { title: 'Handle Missing Values', sub: 'Impute using mean / mode' },
  duplicates: { title: 'Remove Duplicates', sub: 'Drop exact duplicate rows' },
  encoding: { title: 'Encode Categoricals', sub: 'One-hot encode text columns' },
  scaling: { title: 'Scale Features', sub: 'Standardize numeric columns (z-score)' },
  outliers: { title: 'Cap Outliers', sub: 'IQR-based capping on numeric columns' },
  ready: { title: 'Mark Ready', sub: 'Confirm dataset is ready for modeling' },
};

export default function Datasets({ sub, goSub }) {
  const tab = sub || 'upload';
  return (
    <div>
      <div className="tabs">
        <button className={'tab-btn' + (tab === 'upload' ? ' active' : '')} onClick={() => goSub('upload')}>Upload</button>
        <button className={'tab-btn' + (tab === 'overview' ? ' active' : '')} onClick={() => goSub('overview')}>Overview</button>
        <button className={'tab-btn' + (tab === 'cleaning' ? ' active' : '')} onClick={() => goSub('cleaning')}>Cleaning</button>
      </div>
      {tab === 'upload' && <UploadTab goSub={goSub} />}
      {tab === 'overview' && <OverviewTab />}
      {tab === 'cleaning' && <CleaningTab />}
    </div>
  );
}

function UploadTab({ goSub }) {
  const { dispatch, toast } = useApp();
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(null); // {name, pct, meta}
  const fileInput = useRef(null);
  const timerRef = useRef(null);

  const handleFile = useCallback((file) => {
    if (!file.name.toLowerCase().endsWith('.csv')) { toast('Please upload a .csv file.'); return; }
    setProgress({ name: file.name, pct: 0, meta: 'Reading & parsing · 0%' });
    let pct = 0;
    timerRef.current = setInterval(() => {
      pct += Math.random() * 22;
      if (pct >= 90) { pct = 90; clearInterval(timerRef.current); }
      setProgress((p) => (p ? { ...p, pct, meta: `Reading & parsing · ${Math.floor(pct)}%` } : p));
    }, 120);

    Papa.parse(file, {
      header: true, dynamicTyping: true, skipEmptyLines: true,
      complete: (results) => {
        clearInterval(timerRef.current);
        const rows = results.data;
        const columns = results.meta.fields || Object.keys(rows[0] || {});
        dispatch({ type: 'LOAD_CSV', payload: { fileName: file.name, rows, columns } });
        const st = currentStats(rows, columns, {});
        setProgress({ name: file.name, pct: 100, meta: `Parsed ${st.rows.toLocaleString()} rows · ${st.cols} columns` });
        dispatch({ type: 'LOG_ACTIVITY', text: `Uploaded ${file.name} — ${st.rows.toLocaleString()} rows, ${st.cols} columns` });
        setTimeout(() => goSub('overview'), 500);
      },
      error: () => { clearInterval(timerRef.current); toast('Could not parse this file — check it is a valid CSV.'); },
    });
  }, [dispatch, toast, goSub]);

  return (
    <div className="upload-shell">
      <div
        className={'dropzone' + (drag ? ' drag' : '')}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={(e) => { e.preventDefault(); setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]); }}
      >
        <div className="dz-icon"><IconUpload /></div>
        <div className="dz-title">Upload your dataset</div>
        <div className="dz-sub">Drag & drop a CSV file here, or browse your computer</div>
        <button className="btn btn-primary btn-lg" onClick={() => fileInput.current?.click()}>Browse Files</button>
        <input ref={fileInput} type="file" accept=".csv" style={{ display: 'none' }} onChange={(e) => { if (e.target.files.length) handleFile(e.target.files[0]); }} />
        <div className="dz-divider">or</div>
        <div className="dz-sub" style={{ marginBottom: 0 }}>Try a sample dataset to explore the platform</div>
        <div className="dz-formats">Supported format: .csv · Max recommended size: 10 MB</div>

        {progress && (
          <div className="upload-progress show">
            <div className="upfile-row">
              <div className="upfile-icon"><IconFile /></div>
              <div style={{ flex: 1, textAlign: 'left' }}>
                <div className="upfile-name">{progress.name}</div>
                <div className="upfile-meta">{progress.meta}</div>
                <div className="upfile-track"><div className="upfile-fill" style={{ width: progress.pct + '%' }} /></div>
              </div>
              {progress.pct >= 100 && <IconCheck style={{ width: 18, height: 18, stroke: 'var(--emerald)' }} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function OverviewTab() {
  const { state, dispatch, hasData } = useApp();
  if (!hasData()) {
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox />
        <h3>No dataset loaded</h3>
        <p>Upload a CSV from the Upload tab to see a live preview, stats and an AI-generated summary here.</p>
      </div></div>
    );
  }
  const st = currentStats(state.data, state.columns, state.dtypes);
  const rows = getPreviewRows(state.data, state.columns, state.preview);
  const { page, pageSize, sortCol, sortDir } = state.preview;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const curPage = Math.min(page, totalPages);
  const pageRows = rows.slice((curPage - 1) * pageSize, curPage * pageSize);

  const setSort = (col) => {
    if (sortCol === col) dispatch({ type: 'SET_PREVIEW', payload: { sortDir: sortDir * -1 } });
    else dispatch({ type: 'SET_PREVIEW', payload: { sortCol: col, sortDir: 1 } });
  };

  const dtypeCounts = st.typeCounts;

  return (
    <div>
      <div className="split">
        <div className="card" style={{ padding: 20 }}>
          <div className="section-title" style={{ marginBottom: 2 }}>Dataset Info</div>
          <div className="section-sub" style={{ marginBottom: 14 }}>{state.fileName}</div>
          <div className="info-row"><div className="info-label">Rows</div><div className="info-val">{st.rows.toLocaleString()}</div></div>
          <div className="info-row"><div className="info-label">Columns</div><div className="info-val">{st.cols}</div></div>
          <div className="info-row"><div className="info-label">Missing values</div><div className="info-val">{st.missing.toLocaleString()} ({st.missingPct.toFixed(1)}%)</div></div>
          <div className="info-row"><div className="info-label">Duplicate rows</div><div className="info-val">{st.duplicates.toLocaleString()}</div></div>
          <div className="dtype-chips">
            <span className="chip">{dtypeCounts.numeric} numeric</span>
            <span className="chip">{dtypeCounts.categorical} categorical</span>
            <span className="chip">{dtypeCounts.bool} boolean</span>
            {dtypeCounts.unknown > 0 && <span className="chip">{dtypeCounts.unknown} unknown</span>}
          </div>
          <div className="target-row">
            <label>Target column (for modeling)</label>
            <select className="select-box" value={state.targetColumn || ''} onChange={(e) => dispatch({ type: 'SET_TARGET_COLUMN', col: e.target.value })}>
              {state.columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {state.targetColumn && state.dtypes[state.targetColumn] && state.dtypes[state.targetColumn].unique !== 2 && (
              <div className="target-warn">This column has {state.dtypes[state.targetColumn].unique} unique values — classification needs exactly 2.</div>
            )}
          </div>
        </div>

        <div className="ai-summary-card">
          <div className="ai-summary-head">
            <div className="ai-avatar">✨</div>
            <div>
              <div className="ai-summary-title">AI Summary</div>
              <div className="ai-summary-sub">Generated live from your data</div>
            </div>
          </div>
          <ul className="ai-list">
            <li><IconSparkle />This dataset has <b>{st.rows.toLocaleString()}</b> rows across <b>{st.cols}</b> columns, made up of {dtypeCounts.numeric} numeric, {dtypeCounts.categorical} categorical and {dtypeCounts.bool} boolean fields.</li>
            <li><IconSparkle />{st.missing > 0 ? `${st.missing.toLocaleString()} missing values (${st.missingPct.toFixed(1)}%) were detected — run the Missing Values step in Cleaning to impute them.` : 'No missing values were detected in this dataset.'}</li>
            <li><IconSparkle />{st.duplicates > 0 ? `${st.duplicates.toLocaleString()} duplicate rows were found and can be removed in Cleaning.` : 'No duplicate rows were found.'}</li>
            <li><IconSparkle />Suggested target column: <b>{state.targetColumn || '—'}</b>{state.targetColumn && state.dtypes[state.targetColumn] ? ` (${state.dtypes[state.targetColumn].unique} unique values)` : ''}.</li>
          </ul>
        </div>
      </div>

      <div className="card" style={{ padding: 20 }}>
        <div className="table-toolbar">
          <div className="table-search">
            <IconSearch />
            <input placeholder="Search rows…" value={state.preview.search} onChange={(e) => dispatch({ type: 'SET_PREVIEW', payload: { search: e.target.value, page: 1 } })} />
          </div>
          <div className="section-sub" style={{ marginLeft: 'auto' }}>{rows.length.toLocaleString()} rows match</div>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {state.columns.map((c) => (
                  <th key={c} onClick={() => setSort(c)}>{c}{sortCol === c ? (sortDir === 1 ? ' ▲' : ' ▼') : ''}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r, i) => (
                <tr key={i}>
                  {state.columns.map((c) => (
                    <td key={c}>{isMissing(r[c]) ? <span className="cell-null">null</span> : (typeof r[c] === 'number' ? (Number.isInteger(r[c]) ? r[c] : r[c].toFixed(3)) : String(r[c]))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <div className="pagination-info">Page {curPage} of {totalPages}</div>
          <div className="pagination-btns">
            <button className="pg-btn" disabled={curPage <= 1} onClick={() => dispatch({ type: 'SET_PREVIEW', payload: { page: curPage - 1 } })}>‹</button>
            <button className="pg-btn active">{curPage}</button>
            <button className="pg-btn" disabled={curPage >= totalPages} onClick={() => dispatch({ type: 'SET_PREVIEW', payload: { page: curPage + 1 } })}>›</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CleaningTab() {
  const { state, dispatch, hasData, toast, isSolo } = useApp();
  if (!hasData()) {
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox /><h3>No dataset loaded</h3><p>Upload a CSV first, then come back here to run the cleaning pipeline.</p>
      </div></div>
    );
  }
  const runStep = (key) => {
    const idx = STEP_ORDER.indexOf(key);
    for (let i = 0; i < idx; i++) {
      if (state.cleaningStatus[STEP_ORDER[i]] !== 'done') { toast(`Run "${STEP_ORDER[i]}" first.`); return; }
    }
    if (key === 'encoding' && !state.targetColumn) { toast('Select a target column first.'); return; }
    dispatch({ type: 'RUN_CLEAN_STEP', key });
  };

  const active = state.activeCleanStep;
  const detail = state.cleaningDetails[active];
  const status = state.cleaningStatus;
  const allDone = STEP_ORDER.every((k) => status[k] === 'done');

  return (
    <div className="clean-wrap">
      <div className="clean-steps">
        {STEP_ORDER.map((key) => {
          const meta = STEP_META[key];
          const done = status[key] === 'done';
          const isCurrent = key === active;
          return (
            <button key={key} className={'clean-step' + (done ? ' done' : '') + (isCurrent ? ' current' : '')} onClick={() => dispatch({ type: 'SET_ACTIVE_CLEAN_STEP', key })}>
              <div className="step-node">{done ? <IconCheck /> : <IconEmptyBox />}</div>
              <div className="step-body">
                <div className="step-title">{meta.title}</div>
                <div className="step-sub">{meta.sub}</div>
                {done && <span className="pill pill-emerald step-tag">Done</span>}
              </div>
            </button>
          );
        })}
      </div>

      <div className="clean-side">
        <div className="clean-side-head">
          <h3>{STEP_META[active].title}</h3>
          {status[active] !== 'done'
            ? <button className="btn btn-primary btn-sm" onClick={() => runStep(active)}>Run Step</button>
            : <span className="pill pill-emerald">Complete</span>}
        </div>
        {!detail && status[active] !== 'done' && <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>{STEP_META[active].sub}. Run this step to see live results computed from your dataset.</p>}
        {detail && renderDetail(active, detail)}

        {allDone && (
          <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--border-soft)' }}>
            {isSolo() ? (
              <div className="pill pill-emerald"><IconCheck style={{ width: 11, height: 11 }} />Ready to train — solo accounts skip approval</div>
            ) : (
              <>
                {state.datasetCertification.status === 'draft' && (
                  <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => { dispatch({ type: 'SUBMIT_CERTIFICATION' }); toast('Submitted for certification.'); }}>Submit for Certification</button>
                )}
                {state.datasetCertification.status === 'pending' && <div className="pill pill-amber">Awaiting admin certification</div>}
                {state.datasetCertification.status === 'certified' && <div className="pill pill-emerald">Certified — ready for analysis requests</div>}
                {state.datasetCertification.status === 'rejected' && <div className="target-warn" style={{ marginTop: 0 }}>Rejected: {state.datasetCertification.rejectionReason}</div>}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function renderDetail(key, detail) {
  const row = (label, val) => <div className="clean-detail-row" key={label}><span>{label}</span><b>{val}</b></div>;
  if (key === 'inspect') return <div>{row('Rows', detail.rows?.toLocaleString())}{row('Columns', detail.cols)}{row('Missing values', detail.missing?.toLocaleString())}{row('Duplicate rows', detail.duplicates?.toLocaleString())}</div>;
  if (key === 'missing') return <div>{row('Values imputed', detail.filled?.toLocaleString())}</div>;
  if (key === 'duplicates') return <div>{row('Rows removed', detail.removed?.toLocaleString())}</div>;
  if (key === 'encoding') return <div>{row('Columns encoded', detail.colsEncoded)}{row('New binary columns', detail.newCols)}</div>;
  if (key === 'scaling') return <div>{row('Columns standardized', detail.scaled)}</div>;
  if (key === 'outliers') return <div>{row('Values capped', detail.capped?.toLocaleString())}</div>;
  return null;
}

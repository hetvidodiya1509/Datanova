import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import Papa from 'papaparse';
import { useApp } from '../../state/store';
import { datasetsApi } from '../../lib/api';
import { useAi } from '../../lib/useAi';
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

function SavedDatasetsList({ onLoaded }) {
  const { state, dispatch, toast, refreshRoleData } = useApp();
  const [datasets, setDatasets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingId, setLoadingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    datasetsApi.list()
      .then(({ datasets }) => { if (!cancelled) setDatasets(datasets); })
      .catch(() => { /* silent — this list is a convenience, not critical path */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const load = async (id) => {
    setLoadingId(id);
    try {
      const { dataset } = await datasetsApi.get(id);
      dispatch({ type: 'LOAD_SAVED_DATASET', payload: dataset });
      toast(dataset.isOwner === false ? `Opened teammate dataset "${dataset.fileName}" (read-only).` : `Loaded "${dataset.fileName}".`);
      onLoaded?.();
    } catch (err) {
      toast(err.message || 'Could not load this dataset.');
    } finally {
      setLoadingId(null);
    }
  };

  const remove = async (d) => {
    const ok = window.confirm(
      `Delete "${d.fileName}" from your saved datasets?\n\nThis also removes its saved dashboard and any analysis requests for it. This can't be undone.`
    );
    if (!ok) return;
    setDeletingId(d.id);
    try {
      await datasetsApi.remove(d.id);
      setDatasets((prev) => prev.filter((x) => x.id !== d.id));
      if (state.savedDatasetId === d.id) {
        dispatch({ type: 'SET_SAVED_DATASET_ID', id: null, readOnly: false, certification: { status: 'draft', rejectionReason: null, reviewNote: null, reviewedByName: null, reviewedAt: null, submittedAt: null } });
      }
      refreshRoleData();
      toast(`Deleted "${d.fileName}".`);
    } catch (err) {
      toast(err.message || 'Could not delete this dataset.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading || datasets.length === 0) return null;

  const certPill = { draft: 'pill-neutral', pending: 'pill-amber', certified: 'pill-emerald', rejected: 'pill-rose' };

  return (
    <div className="card" style={{ padding: 20 }}>
      <div className="section-title" style={{ fontSize: 15, marginBottom: 2 }}>Saved &amp; Team Datasets</div>
      <div className="section-sub" style={{ marginBottom: 12 }}>Datasets you saved or shared within your team. Teammate datasets open read-only.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {datasets.map((d) => {
          const isOwner = d.isOwner !== undefined ? d.isOwner : (d.ownerId === state.authUser?.id);
          const certStatus = d.certification?.status || 'draft';
          const isPending = certStatus === 'pending';
          const note = d.certification?.rejectionReason || d.certification?.reviewNote;

          return (
            <div key={d.id} className="queue-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <span style={{ flexShrink: 0, display: 'inline-flex' }}><IconFile style={{ width: 18, height: 18 }} /></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: 13.5, wordBreak: 'break-word' }}>{d.fileName}</span>
                    <span className={'pill ' + (certPill[certStatus] || 'pill-neutral')} style={{ textTransform: 'capitalize' }}>
                      {certStatus}
                    </span>
                    {!isOwner && <span className="pill pill-neutral">Team · Read-only</span>}
                  </div>
                  <div className="section-sub">
                    {d.rows.toLocaleString()} rows · {d.cols} columns{d.ownerName ? ` · Owner: ${d.ownerName}` : ''}
                  </div>
                  {note && (
                    <div style={{ fontSize: 11.5, marginTop: 2, color: certStatus === 'rejected' ? 'var(--rose)' : 'var(--emerald)' }}>
                      {certStatus === 'rejected' ? `Rejected: ${note}` : `Admin note: ${note}`}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button className="btn btn-secondary btn-sm" disabled={loadingId !== null || deletingId !== null} onClick={() => load(d.id)}>
                  {loadingId === d.id ? 'Loading…' : (isOwner ? 'Load' : 'View')}
                </button>
                {isOwner && (
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={loadingId !== null || deletingId !== null || isPending}
                    title={isPending ? 'Cannot delete while awaiting admin certification' : 'Delete dataset'}
                    onClick={() => remove(d)}
                  >
                    {deletingId === d.id ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function UploadTab({ goSub }) {
  const { dispatch, toast, isFree } = useApp();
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
        const rawRows = results.data;
        const columns = results.meta.fields || Object.keys(rawRows[0] || {});
        let rows = rawRows;

        if (isFree() && rawRows.length > 10000) {
          rows = rawRows.slice(0, 10000);
          toast(`Free plan limit: dataset capped to first 10,000 rows (original: ${rawRows.length.toLocaleString()}). Upgrade to Pro for up to 500k rows.`);
        }

        dispatch({ type: 'LOAD_CSV', payload: { fileName: file.name, rows, columns } });
        const st = currentStats(rows, columns, {});
        setProgress({ name: file.name, pct: 100, meta: `Parsed ${st.rows.toLocaleString()} rows · ${st.cols} columns` });
        dispatch({ type: 'LOG_ACTIVITY', text: `Uploaded ${file.name} — ${st.rows.toLocaleString()} rows, ${st.cols} columns` });
        setTimeout(() => goSub('overview'), 500);
      },
      error: () => { clearInterval(timerRef.current); toast('Could not parse this file — check it is a valid CSV.'); },
    });
  }, [dispatch, toast, goSub, isFree]);

  return (
    <div className="upload-shell" style={{ display: 'flex', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
      <div
        className={'dropzone' + (drag ? ' drag' : '')}
        style={{ flex: '1 1 420px' }}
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

      <div style={{ flex: '1 1 320px' }}>
        <SavedDatasetsList onLoaded={() => goSub('overview')} />
      </div>
    </div>
  );
}

function OverviewTab() {
  const { state, dispatch, hasData } = useApp();

  // Aggregates only — column names, counts, rates. Raw rows are never sent.
  const st = hasData() ? currentStats(state.data, state.columns, state.dtypes) : null;
  const aiFacts = useMemo(() => {
    if (!st) return null;
    const target = state.targetColumn;
    return {
      fileName: state.fileName,
      rows: st.rows,
      columns: st.cols,
      missingValues: st.missing,
      missingPercent: Number(st.missingPct.toFixed(1)),
      duplicateRows: st.duplicates,
      columnTypeCounts: st.typeCounts,
      targetColumn: target || null,
      targetUniqueValues: target && state.dtypes[target] ? state.dtypes[target].unique : null,
      columnNames: state.columns.slice(0, 40).map((c) => ({ name: c, type: state.dtypes[c] ? state.dtypes[c].type : 'unknown' })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data, state.columns, state.dtypes, state.targetColumn, state.fileName]);
  const ai = useAi('dataset-summary', aiFacts);
  const aiDone = ai.status === 'done' && ai.data && Array.isArray(ai.data.points);

  if (!hasData()) {
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox />
        <h3>No dataset loaded</h3>
        <p>Upload a CSV from the Upload tab to see a live preview, stats and an AI-generated summary here.</p>
      </div></div>
    );
  }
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
            <select
              className="select-box"
              disabled={state.savedDatasetReadOnly || state.datasetCertification.status === 'pending'}
              value={state.targetColumn || ''}
              onChange={(e) => dispatch({ type: 'SET_TARGET_COLUMN', col: e.target.value })}
            >
              {state.columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {state.savedDatasetReadOnly && (
              <div className="section-sub" style={{ marginTop: 4 }}>Read-only teammate dataset — target column cannot be edited.</div>
            )}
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
              <div className="ai-summary-sub">{aiDone ? 'Written by Gemini from your dataset\u2019s statistics' : (ai.status === 'loading' ? 'Asking Gemini\u2026' : 'Generated live from your data')}</div>
            </div>
          </div>
          <ul className="ai-list">
            {aiDone ? ai.data.points.map((line, i) => <li key={i}><IconSparkle /><span>{line}</span></li>) : (<>
            <li><IconSparkle /><span>This dataset has <b>{st.rows.toLocaleString()}</b> rows across <b>{st.cols}</b> columns, made up of {dtypeCounts.numeric} numeric, {dtypeCounts.categorical} categorical and {dtypeCounts.bool} boolean fields.</span></li>
            <li><IconSparkle /><span>{st.missing > 0 ? `${st.missing.toLocaleString()} missing values (${st.missingPct.toFixed(1)}%) were detected — run the Missing Values step in Cleaning to impute them.` : 'No missing values were detected in this dataset.'}</span></li>
            <li><IconSparkle /><span>{st.duplicates > 0 ? `${st.duplicates.toLocaleString()} duplicate rows were found and can be removed in Cleaning.` : 'No duplicate rows were found.'}</span></li>
            <li><IconSparkle /><span>Suggested target column: <b>{state.targetColumn || '—'}</b>{state.targetColumn && state.dtypes[state.targetColumn] ? ` (${state.dtypes[state.targetColumn].unique} unique values)` : ''}.</span></li>
            </>)}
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
  const { state, dispatch, hasData, toast, isSolo, refreshRoleData } = useApp();
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!hasData()) {
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox /><h3>No dataset loaded</h3><p>Upload a CSV first, then come back here to run the cleaning pipeline.</p>
      </div></div>
    );
  }
  const lockedPending = !isSolo() && state.datasetCertification.status === 'pending';
  const lockedReadOnly = Boolean(state.savedDatasetReadOnly);

  const runStep = (key) => {
    if (lockedReadOnly) { toast('Teammate datasets are read-only.'); return; }
    if (lockedPending) { toast('Dataset is locked while awaiting admin certification.'); return; }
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

  const payloadFromState = () => ({
    fileName: state.fileName,
    columns: state.columns,
    data: state.data,
    dtypes: state.dtypes,
    targetColumn: state.targetColumn,
    before: state.before,
    cleaningStatus: state.cleaningStatus,
    cleaningDetails: state.cleaningDetails,
    preScaleData: state.preScaleData,
    preScaleColumns: state.preScaleColumns,
  });

  // Persists the cleaned dataset to MongoDB. Only possible once every
  // cleaning step is done — the backend enforces this too.
  const saveDataset = async (alsoSubmit = false) => {
    setSaving(true);
    try {
      const { dataset } = await datasetsApi.create(payloadFromState());
      let finalDataset = dataset;
      if (alsoSubmit && !isSolo()) {
        const subRes = await datasetsApi.submitCertification(dataset.id);
        finalDataset = subRes.dataset;
        dispatch({ type: 'SUBMIT_CERTIFICATION' });
      }
      dispatch({ type: 'SET_SAVED_DATASET_ID', id: finalDataset.id, certification: finalDataset.certification });
      refreshRoleData();
      toast(alsoSubmit && !isSolo() ? 'Dataset saved and submitted for admin certification.' : 'Dataset saved.');
    } catch (err) {
      toast(err.message || 'Could not save dataset.');
    } finally {
      setSaving(false);
    }
  };

  const submitForCertification = async () => {
    if (!state.savedDatasetId) { toast('Save the dataset first.'); return; }
    setSubmitting(true);
    try {
      // Sync latest cleaned rows/target first if the dataset was previously rejected
      if (state.datasetCertification.status === 'rejected') {
        await datasetsApi.update(state.savedDatasetId, payloadFromState());
      }
      const { dataset } = await datasetsApi.submitCertification(state.savedDatasetId);
      dispatch({ type: 'SUBMIT_CERTIFICATION' });
      dispatch({ type: 'SET_SAVED_DATASET_ID', id: dataset.id, certification: dataset.certification });
      refreshRoleData();
      toast('Submitted for certification.');
    } catch (err) {
      toast(err.message || 'Could not submit for certification.');
    } finally {
      setSubmitting(false);
    }
  };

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
        {lockedReadOnly && (
          <div className="target-warn" style={{ marginBottom: 14 }}>
            Viewing teammate dataset (read-only). Editing, saving, and certification actions are disabled.
          </div>
        )}
        <div className="clean-side-head">
          <h3>{STEP_META[active].title}</h3>
          {status[active] !== 'done'
            ? <button className="btn btn-primary btn-sm" disabled={lockedReadOnly || lockedPending} onClick={() => runStep(active)}>Run Step</button>
            : <span className="pill pill-emerald">Complete</span>}
        </div>
        {!detail && status[active] !== 'done' && <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>{STEP_META[active].sub}. Run this step to see live results computed from your dataset.</p>}
        {detail && renderDetail(active, detail)}

        {allDone && !lockedReadOnly && (
          <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--border-soft)' }}>
            {!state.savedDatasetId ? (
              isSolo() ? (
                <button className="btn btn-primary" style={{ width: '100%' }} disabled={saving} onClick={() => saveDataset(false)}>
                  {saving ? 'Saving…' : 'Save Dataset'}
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button className="btn btn-primary" style={{ width: '100%' }} disabled={saving} onClick={() => saveDataset(true)}>
                    {saving ? 'Saving & Submitting…' : 'Save & Submit for Certification'}
                  </button>
                  <button className="btn btn-secondary" style={{ width: '100%' }} disabled={saving} onClick={() => saveDataset(false)}>
                    Save as Draft Only
                  </button>
                </div>
              )
            ) : isSolo() ? (
              <div className="pill pill-emerald"><IconCheck style={{ width: 11, height: 11 }} />Saved — ready to train (solo accounts skip approval)</div>
            ) : (
              <>
                {state.datasetCertification.status === 'draft' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="section-sub">Saved as Draft. Submit this dataset to an Admin for certification before requesting analysis.</div>
                    <button className="btn btn-primary" style={{ width: '100%' }} disabled={submitting} onClick={submitForCertification}>
                      {submitting ? 'Submitting…' : 'Submit for Certification'}
                    </button>
                  </div>
                )}
                {state.datasetCertification.status === 'pending' && <div className="pill pill-amber">Awaiting admin certification (locked)</div>}
                {state.datasetCertification.status === 'certified' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="pill pill-emerald">Certified — ready for analysis requests</div>
                    {state.datasetCertification.reviewNote && (
                      <div style={{ fontSize: 12, color: 'var(--emerald)' }}>Admin Note: {state.datasetCertification.reviewNote}</div>
                    )}
                  </div>
                )}
                {state.datasetCertification.status === 'rejected' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="target-warn" style={{ marginTop: 0 }}>
                      Rejected: {state.datasetCertification.rejectionReason || state.datasetCertification.reviewNote || 'Changes requested'}
                    </div>
                    <button className="btn btn-primary" style={{ width: '100%' }} disabled={submitting} onClick={submitForCertification}>
                      {submitting ? 'Resubmitting…' : 'Resubmit for Certification'}
                    </button>
                  </div>
                )}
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
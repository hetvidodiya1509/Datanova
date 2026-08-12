import { useApp } from '../../state/store';
import { currentStats } from '../../lib/dataUtils';
import { IconEmptyBox, IconFile, IconCheck } from '../Icons';

function toCSV(data, columns) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = columns.map(esc).join(',');
  const rows = data.map((r) => columns.map((c) => esc(r[c])).join(','));
  return [header, ...rows].join('\n');
}

export default function Reports() {
  const { state, hasData, hasModel, toast } = useApp();

  if (!hasData()) {
    return (
      <div className="card"><div className="empty-state">
        <IconEmptyBox /><h3>No reports yet</h3><p>Upload and clean a dataset to generate a report here.</p>
      </div></div>
    );
  }

  const st = currentStats(state.data, state.columns, state.dtypes);

  const downloadCleanedCSV = () => {
    const csv = toCSV(state.data, state.columns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = (state.fileName || 'dataset').replace(/\.csv$/i, '') + '_cleaned.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('Cleaned dataset downloaded.');
  };

  const downloadSummary = () => {
    const lines = [
      `Datanova Report — ${state.fileName}`,
      `Generated: ${new Date().toLocaleString()}`,
      '',
      `Rows: ${st.rows}`, `Columns: ${st.cols}`,
      `Missing values: ${st.missing} (${st.missingPct.toFixed(1)}%)`,
      `Duplicate rows: ${st.duplicates}`,
      `Target column: ${state.targetColumn || '—'}`,
      '',
    ];
    if (hasModel()) {
      lines.push('Best model: ' + state.bestModel.name);
      lines.push('Accuracy: ' + (state.bestModel.metrics.accuracy * 100).toFixed(1) + '%');
      lines.push('Precision: ' + (state.bestModel.metrics.precision * 100).toFixed(1) + '%');
      lines.push('Recall: ' + (state.bestModel.metrics.recall * 100).toFixed(1) + '%');
      lines.push('F1: ' + (state.bestModel.metrics.f1 * 100).toFixed(1) + '%');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = (state.fileName || 'dataset').replace(/\.csv$/i, '') + '_report.txt';
    a.click();
    URL.revokeObjectURL(url);
    toast('Report downloaded.');
  };

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Reports</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>Export what Datanova computed from your dataset this session.</div>

      <div className="grid grid-2">
        <div className="card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div className="upfile-icon"><IconFile /></div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{state.fileName}</div>
              <div className="section-sub">{st.rows.toLocaleString()} rows · {st.cols} columns</div>
            </div>
          </div>
          <div className="clean-detail-row"><span>Missing values</span><b>{st.missing.toLocaleString()}</b></div>
          <div className="clean-detail-row"><span>Duplicate rows</span><b>{st.duplicates.toLocaleString()}</b></div>
          <div className="clean-detail-row"><span>Certification</span><b style={{ textTransform: 'capitalize' }}>{state.datasetCertification.status}</b></div>
          {hasModel() && <div className="clean-detail-row"><span>Best model</span><b>{state.bestModel.name} ({(state.bestModel.metrics.accuracy * 100).toFixed(1)}%)</b></div>}
          <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={downloadSummary}><IconCheck style={{ width: 15, height: 15 }} />Download Summary</button>
            <button className="btn btn-secondary" onClick={downloadCleanedCSV}>Download Cleaned CSV</button>
          </div>
        </div>

        <div className="card" style={{ padding: 22 }}>
          <div className="section-title" style={{ marginBottom: 10 }}>Cleaning Pipeline</div>
          {Object.entries(state.cleaningStatus).map(([k, v]) => (
            <div className="clean-detail-row" key={k}>
              <span style={{ textTransform: 'capitalize' }}>{k}</span>
              <span className={'pill ' + (v === 'done' ? 'pill-emerald' : 'pill-neutral')}>{v === 'done' ? 'Done' : 'Pending'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { useApp } from '../../state/store';

const badgeClass = { pending: 'badge-pending', certified: 'badge-certified', rejected: 'badge-rejected' };

export default function Certification() {
  const { state, dispatch, toast, hasData } = useApp();

  const liveItem = hasData() ? {
    id: 'live', isLive: true, name: state.fileName, owner: 'Hetvi Thakkar (you)', team: 'Marketing Team',
    uploadDate: new Date().toISOString().slice(0, 10), rows: state.data.length, cols: state.columns.length,
    missing: state.before.missing, duplicates: state.before.duplicates, cleaningStatus: state.cleaningStatus.ready === 'done' ? 'Complete' : 'In progress',
    status: state.datasetCertification.status === 'draft' ? null : state.datasetCertification.status,
    rejectionReason: state.datasetCertification.rejectionReason,
  } : null;

  const items = [
    ...(liveItem && liveItem.status ? [liveItem] : []),
    ...state.certificationQueue,
  ].sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1));

  const decide = (item, status, reasonPrefix) => {
    let reason = null;
    if (status === 'rejected') {
      reason = window.prompt(`${reasonPrefix || 'Reason for rejecting'} "${item.name}"?`);
      if (reason === null) return;
      reason = reason || 'No reason given';
    }
    const logText = `Dataset "${item.name}" ${status}`;
    if (item.isLive) {
      dispatch({ type: 'CERT_LIVE_DECISION', status, reason, logText });
    } else {
      dispatch({ type: 'CERT_QUEUE_DECISION', id: item.id, status, reason, logText });
    }
    toast(`${status === 'certified' ? 'Certified' : status === 'rejected' ? 'Rejected' : 'Updated'} "${item.name}".`);
  };

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Dataset Certification</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>Review datasets submitted by analysts before they can be used for analysis requests.</div>
      {items.length === 0 ? (
        <div className="card"><div className="empty-state"><p>No datasets are waiting on certification.</p></div></div>
      ) : items.map((c) => (
        <div className="queue-item" key={c.id}>
          <div className="queue-item-head">
            <div>
              <div className="queue-item-title">{c.name}{c.isLive && <span className="pill pill-neutral" style={{ marginLeft: 8 }}>Your live session</span>}</div>
              <div className="queue-item-sub">Owner: {c.owner} · {c.team} · Uploaded {c.uploadDate}</div>
            </div>
            <span className={'badge-status ' + (badgeClass[c.status] || 'badge-draft')}>{c.status ? c.status[0].toUpperCase() + c.status.slice(1) : 'Draft'}</span>
          </div>
          <div className="queue-meta-row">
            <div><b>{Number(c.rows).toLocaleString()}</b>Rows</div>
            <div><b>{c.cols}</b>Columns</div>
            <div><b>{Number(c.missing).toLocaleString()}</b>Missing</div>
            <div><b>{Number(c.duplicates).toLocaleString()}</b>Duplicates</div>
          </div>
          {c.status === 'pending' && (
            <div className="queue-actions">
              <button className="btn btn-primary btn-sm" onClick={() => decide(c, 'certified')}>Approve</button>
              <button className="btn btn-danger btn-sm" onClick={() => decide(c, 'rejected')}>Reject</button>
              <button className="btn btn-secondary btn-sm" onClick={() => decide(c, 'rejected', 'What changes are needed')}>Request Changes</button>
            </div>
          )}
          {c.status === 'rejected' && <div style={{ fontSize: 12.5, color: 'var(--rose)' }}>Reason: {c.rejectionReason || '—'}</div>}
        </div>
      ))}
    </div>
  );
}

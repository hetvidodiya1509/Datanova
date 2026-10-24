import { useEffect, useState } from 'react';
import { useApp } from '../../state/store';
import { datasetsApi } from '../../lib/api';

const badgeClass = { pending: 'badge-pending', certified: 'badge-certified', rejected: 'badge-rejected' };

export default function Certification() {
  const { toast } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = () => {
    setLoading(true);
    datasetsApi.certificationQueue()
      .then(({ queue }) => {
        setItems(queue.slice().sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1)));
        setError(null);
      })
      .catch((err) => { setError(err.message); toast(err.message); })
      .finally(() => setLoading(false));
  };

  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async (item, status, reasonPrefix) => {
    let reason = null;
    if (status === 'rejected') {
      reason = window.prompt(`${reasonPrefix || 'Reason for rejecting'} "${item.name}"?`);
      if (reason === null) return;
      reason = reason || 'No reason given';
    }
    setBusyId(item.id);
    try {
      await datasetsApi.certificationDecision(item.id, { status, reason });
      toast(`${status === 'certified' ? 'Certified' : 'Rejected'} "${item.name}".`);
      load(); // refresh from the server so status/reason are exactly what's stored
    } catch (err) {
      toast(err.message || 'Could not record decision.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Dataset Certification</div>
        <div className="section-sub">Loading certification queue…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Dataset Certification</div>
        <div className="target-warn">{error}</div>
      </div>
    );
  }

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
              <div className="queue-item-title">{c.name}</div>
              <div className="queue-item-sub">Owner: {c.owner} · {c.team}{c.submittedAt ? ` · Submitted ${new Date(c.submittedAt).toLocaleDateString()}` : ''}</div>
            </div>
            <span className={'badge-status ' + (badgeClass[c.status] || 'badge-draft')}>{c.status[0].toUpperCase() + c.status.slice(1)}</span>
          </div>
          <div className="queue-meta-row">
            <div><b>{Number(c.rows).toLocaleString()}</b>Rows</div>
            <div><b>{c.cols}</b>Columns</div>
            <div><b>{Number(c.missing).toLocaleString()}</b>Missing</div>
            <div><b>{Number(c.duplicates).toLocaleString()}</b>Duplicates</div>
          </div>
          {c.status === 'pending' && (
            <div className="queue-actions">
              <button className="btn btn-primary btn-sm" disabled={busyId === c.id} onClick={() => decide(c, 'certified')}>Approve</button>
              <button className="btn btn-danger btn-sm" disabled={busyId === c.id} onClick={() => decide(c, 'rejected')}>Reject</button>
              <button className="btn btn-secondary btn-sm" disabled={busyId === c.id} onClick={() => decide(c, 'rejected', 'What changes are needed')}>Request Changes</button>
            </div>
          )}
          {c.status === 'rejected' && <div style={{ fontSize: 12.5, color: 'var(--rose)' }}>Reason: {c.rejectionReason || '—'}</div>}
        </div>
      ))}
    </div>
  );
}
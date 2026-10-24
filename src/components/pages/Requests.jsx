import { useEffect, useState } from 'react';
import { useApp } from '../../state/store';
import { analysisRequestsApi } from '../../lib/api';

const badgeClass = { pending: 'badge-pending', approved: 'badge-certified', rejected: 'badge-rejected' };
const prClass = { Low: 'priority-low', Medium: 'priority-medium', High: 'priority-high', Critical: 'priority-critical' };

export default function Requests() {
  const { toast } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    setLoading(true);
    analysisRequestsApi.queue()
      .then(({ requests }) => {
        setItems(requests.slice().sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1)));
        setError(null);
      })
      .catch((err) => { setError(err.message); toast(err.message); })
      .finally(() => setLoading(false));
  };

  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async (item, status) => {
    let reason = null;
    if (status === 'rejected') {
      reason = window.prompt('Reason for rejecting this analysis request?');
      if (reason === null) return;
      reason = reason || 'No reason given';
    }
    try {
      await analysisRequestsApi.decision(item.id, { status, reason });
      toast(status === 'approved' ? `Approved — training is now unlocked for "${item.name}".` : 'Rejected.');
      load();
    } catch (err) {
      toast(err.message || 'Could not record decision.');
    }
  };

  const saveNotes = async (item, priority, reviewNotes) => {
    try {
      await analysisRequestsApi.setNotes(item.id, { priority, reviewNotes });
      toast('Saved.');
      load();
    } catch (err) {
      toast(err.message || 'Could not save notes.');
    }
  };

  if (loading) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Analysis Requests</div>
        <div className="section-sub">Loading requests…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Analysis Requests</div>
        <div className="target-warn">{error}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Analysis Requests</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>Approve requests to unlock model training for a certified dataset.</div>
      {items.length === 0 ? (
        <div className="card"><div className="empty-state"><p>No analysis requests yet.</p></div></div>
      ) : items.map((r) => <RequestRow key={r.id} r={r} onDecide={decide} onSaveNotes={saveNotes} />)}
    </div>
  );
}

function RequestRow({ r, onDecide, onSaveNotes }) {
  const [priority, setPriority] = useState(r.priority);
  const [notes, setNotes] = useState(r.reviewNotes || '');

  return (
    <div className="queue-item">
      <div className="queue-item-head">
        <div>
          <div className="queue-item-title">{r.name}</div>
          <div className="queue-item-sub">Owner: {r.owner} · {r.team} · Template: {r.templateName || '—'}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          <span className={'badge-status ' + (prClass[r.priority] || 'priority-low')}>{r.priority}</span>
          <span className={'badge-status ' + (badgeClass[r.status] || 'badge-draft')}>{r.status[0].toUpperCase() + r.status.slice(1)}</span>
        </div>
      </div>
      {r.status === 'pending' ? (
        <>
          <div className="inline-form" style={{ marginBottom: 12 }}>
            <select className="select-box" style={{ width: 'auto' }} value={priority} onChange={(e) => setPriority(e.target.value)}>
              {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}
            </select>
            <input className="select-box" style={{ flex: 1, minWidth: 160 }} placeholder="Review notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button className="btn btn-secondary btn-sm" onClick={() => onSaveNotes(r, priority, notes)}>Save Priority &amp; Notes</button>
          </div>
          <div className="queue-actions">
            <button className="btn btn-primary btn-sm" onClick={() => onDecide(r, 'approved')}>Approve</button>
            <button className="btn btn-danger btn-sm" onClick={() => onDecide(r, 'rejected')}>Reject</button>
          </div>
        </>
      ) : r.status === 'rejected' ? (
        <div style={{ fontSize: 12.5, color: 'var(--rose)' }}>Reason: {r.rejectionReason || '—'}</div>
      ) : r.reviewNotes ? (
        <div style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>Notes: {r.reviewNotes}</div>
      ) : null}
    </div>
  );
}
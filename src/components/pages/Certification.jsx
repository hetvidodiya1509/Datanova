import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../state/store';
import { datasetsApi } from '../../lib/api';
import { IconClose, IconSearch, IconDatabase } from '../Icons';

const badgeClass = { pending: 'badge-pending', certified: 'badge-certified', rejected: 'badge-rejected' };
const statusLabel = { pending: 'Pending', certified: 'Approved', rejected: 'Rejected' };

function Modal({ title, sub, wide, onClose, children }) {
  return createPortal(
    <div className="checkout-overlay" onClick={onClose}>
      <div className="checkout-modal" style={wide ? { maxWidth: 'min(860px, 94vw)' } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="checkout-header">
          <div className="checkout-title-wrap">
            <div className="checkout-title-stack">
              <div className="checkout-title">{title}</div>
              {sub && <div className="section-sub">{sub}</div>}
            </div>
          </div>
          <button type="button" className="checkout-close-btn" onClick={onClose} aria-label="Close">
            <IconClose stroke="currentColor" />
          </button>
        </div>
        <div className="checkout-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export default function Certification() {
  const { toast, refreshRoleData } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [tab, setTab] = useState('pending'); // pending | certified | rejected | all
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');

  const [decisionModal, setDecisionModal] = useState(null); // { item, status: 'certified'|'rejected' }
  const [noteInput, setNoteInput] = useState('');
  const [modalErr, setModalErr] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [previewModal, setPreviewModal] = useState(null); // { loading, dataset, error }

  const load = async () => {
    setLoading(true);
    try {
      const { queue } = await datasetsApi.certificationQueue();
      setItems(queue || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not load certification queue.');
      toast(err.message || 'Could not load certification queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => ({
    pending: items.filter((c) => c.status === 'pending').length,
    certified: items.filter((c) => c.status === 'certified').length,
    rejected: items.filter((c) => c.status === 'rejected').length,
    all: items.length,
  }), [items]);

  const teamNames = useMemo(
    () => Array.from(new Set(items.map((c) => c.team).filter((t) => t && t !== '—'))).sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((c) => {
      if (tab !== 'all' && c.status !== tab) return false;
      if (teamFilter !== 'all' && c.team !== teamFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || (c.owner || '').toLowerCase().includes(q) || (c.team || '').toLowerCase().includes(q);
    });
  }, [items, tab, teamFilter, search]);

  const openDecision = (item, status) => {
    setModalErr(null);
    setNoteInput('');
    setDecisionModal({ item, status });
  };

  const submitDecision = async (e) => {
    e.preventDefault();
    const { item, status } = decisionModal;
    const trimmed = noteInput.trim();
    if (status === 'rejected' && !trimmed) {
      setModalErr('A clear reason is required when rejecting a dataset.');
      return;
    }

    setBusyId(item.id);
    setModalErr(null);
    try {
      await datasetsApi.certificationDecision(item.id, {
        status,
        note: trimmed || null,
        reason: status === 'rejected' ? trimmed : null,
      });
      toast(`${status === 'certified' ? 'Certified' : 'Rejected'} "${item.name}".`);
      setDecisionModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      setModalErr(err.message || 'Could not record decision.');
    } finally {
      setBusyId(null);
    }
  };

  const openPreview = async (item) => {
    setPreviewModal({ loading: true, name: item.name, dataset: null, error: null });
    try {
      const { dataset } = await datasetsApi.get(item.id);
      setPreviewModal({ loading: false, name: item.name, dataset, error: null });
    } catch (err) {
      setPreviewModal({ loading: false, name: item.name, dataset: null, error: err.message || 'Could not load preview.' });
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
      <div className="section-sub" style={{ marginBottom: 14 }}>
        Read-only review of datasets submitted by team analysts. Preview rows and missing-value statistics before certifying or rejecting.
      </div>

      <div className="tabs">
        <button type="button" className={'tab-btn' + (tab === 'pending' ? ' active' : '')} onClick={() => setTab('pending')}>
          Pending ({counts.pending})
        </button>
        <button type="button" className={'tab-btn' + (tab === 'certified' ? ' active' : '')} onClick={() => setTab('certified')}>
          Approved ({counts.certified})
        </button>
        <button type="button" className={'tab-btn' + (tab === 'rejected' ? ' active' : '')} onClick={() => setTab('rejected')}>
          Rejected ({counts.rejected})
        </button>
        <button type="button" className={'tab-btn' + (tab === 'all' ? ' active' : '')} onClick={() => setTab('all')}>
          All ({counts.all})
        </button>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div className="table-toolbar" style={{ marginBottom: 0 }}>
          <div className="table-search">
            <IconSearch />
            <input placeholder="Search dataset, owner, or team…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select-box" style={{ width: 'auto' }} value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
            <option value="all">All Teams</option>
            {teamNames.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <p>No datasets in this queue view.</p>
          </div>
        </div>
      ) : (
        filtered.map((c) => (
          <div className="queue-item" key={c.id}>
            <div className="queue-item-head">
              <div>
                <div className="queue-item-title">{c.name}</div>
                <div className="queue-item-sub">
                  Owner: {c.owner} · {c.team}
                  {c.submittedAt ? ` · Submitted ${new Date(c.submittedAt).toLocaleDateString()}` : ''}
                </div>
              </div>
              <span className={'badge-status ' + (badgeClass[c.status] || 'badge-draft')}>
                {statusLabel[c.status] || c.status}
              </span>
            </div>

            <div className="queue-meta-row">
              <div><b>{Number(c.rows || 0).toLocaleString()}</b>Rows</div>
              <div><b>{c.cols || 0}</b>Columns</div>
              <div><b>{Number(c.missing || 0).toLocaleString()} ({Number(c.missingPct || 0).toFixed(1)}%)</b>Missing</div>
              <div><b>{Number(c.duplicates || 0).toLocaleString()}</b>Duplicates</div>
              <div><b>{(c.cleaningSteps || []).length}</b>Cleaning Steps</div>
            </div>

            {(c.cleaningSteps || []).length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {c.cleaningSteps.map((step) => (
                  <span key={step} className="pill pill-neutral" style={{ textTransform: 'capitalize' }}>{step}</span>
                ))}
              </div>
            )}

            <div className="queue-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openPreview(c)}>
                <IconDatabase stroke="currentColor" style={{ width: 13, height: 13 }} /> Preview Dataset
              </button>
              {c.status === 'pending' && (
                <>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busyId === c.id} onClick={() => openDecision(c, 'certified')}>
                    Approve
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" disabled={busyId === c.id} onClick={() => openDecision(c, 'rejected')}>
                    Reject
                  </button>
                </>
              )}
            </div>

            {c.status === 'rejected' && (
              <div style={{ fontSize: 12.5, color: 'var(--rose)', marginTop: 10 }}>
                Rejection Reason: {c.rejectionReason || c.reviewNote || '—'}
                {c.reviewedByName ? ` · Reviewed by ${c.reviewedByName}` : ''}
              </div>
            )}
            {c.status === 'certified' && (c.reviewNote || c.reviewedByName) && (
              <div style={{ fontSize: 12.5, color: 'var(--emerald)', marginTop: 10 }}>
                {c.reviewNote ? `Admin Note: ${c.reviewNote}` : 'Certified'}
                {c.reviewedByName ? ` · Approved by ${c.reviewedByName}` : ''}
              </div>
            )}
          </div>
        ))
      )}

      {decisionModal && (
        <Modal
          title={decisionModal.status === 'certified' ? `Approve "${decisionModal.item.name}"` : `Reject "${decisionModal.item.name}"`}
          sub={decisionModal.status === 'certified' ? 'Optional approval note for the analyst.' : 'Please state what needs to be fixed before resubmission.'}
          onClose={() => setDecisionModal(null)}
        >
          <form className="checkout-form" onSubmit={submitDecision}>
            <div className="checkout-field">
              <label>{decisionModal.status === 'certified' ? 'Review Note (optional)' : 'Rejection Reason (required)'}</label>
              <textarea
                className="checkout-input"
                rows={3}
                placeholder={decisionModal.status === 'certified' ? 'Looks clean and ready for modeling…' : 'Missing values remain or outliers were not handled…'}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
            </div>
            {modalErr && <div className="target-warn">{modalErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDecisionModal(null)}>Cancel</button>
              <button
                type="submit"
                className={decisionModal.status === 'certified' ? 'btn btn-primary' : 'btn btn-danger'}
                disabled={busyId === decisionModal.item.id}
              >
                {busyId === decisionModal.item.id ? 'Saving…' : (decisionModal.status === 'certified' ? 'Confirm Approve' : 'Confirm Reject')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {previewModal && (
        <Modal
          title={`Dataset Preview: ${previewModal.name}`}
          sub="Read-only inspection of column types, cleaning steps & first rows."
          wide
          onClose={() => setPreviewModal(null)}
        >
          {previewModal.loading ? (
            <div className="section-sub">Loading dataset rows…</div>
          ) : previewModal.error ? (
            <div className="target-warn">{previewModal.error}</div>
          ) : previewModal.dataset ? (() => {
            const ds = previewModal.dataset;
            const previewRows = Array.isArray(ds.preScaleData) && ds.preScaleData.length > 0
              ? ds.preScaleData
              : (Array.isArray(ds.data) ? ds.data : []);
            const previewCols = Array.isArray(ds.preScaleColumns) && ds.preScaleColumns.length > 0
              ? ds.preScaleColumns
              : (Array.isArray(ds.columns) ? ds.columns : []);
            const missingCount = ds.before?.missing ?? ds.cleaningDetails?.inspect?.missing ?? 0;

            return (
              <div className="checkout-form">
                <div className="queue-meta-row" style={{ marginBottom: 4 }}>
                  <div><b>{previewRows.length.toLocaleString()}</b>Stored Rows</div>
                  <div><b>{previewCols.length}</b>Columns</div>
                  <div><b>{ds.targetColumn || '—'}</b>Target Column</div>
                  <div><b>{Number(missingCount).toLocaleString()}</b>Missing</div>
                </div>
                {previewRows.length === 0 || previewCols.length === 0 ? (
                  <div className="section-sub" style={{ padding: '12px 0' }}>No preview rows available for this dataset.</div>
                ) : (
                  <div className="data-table-wrap" style={{ maxHeight: 340, overflow: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          {previewCols.map((col) => {
                            const dt = ds.dtypes?.[col];
                            const dtypeLabel = typeof dt === 'string' ? dt : (dt?.kind || 'text');
                            return (
                              <th key={col}>
                                {col} <span style={{ fontWeight: 400, opacity: 0.7 }}>({dtypeLabel})</span>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.slice(0, 15).map((row, idx) => (
                          <tr key={idx}>
                            {previewCols.map((col) => {
                              const val = row?.[col];
                              const text = (val === null || val === undefined || val === '')
                                ? '—'
                                : (typeof val === 'object' ? JSON.stringify(val) : String(val));
                              return <td key={col}>{text}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setPreviewModal(null)}>Close</button>
                </div>
              </div>
            );
          })() : null}
        </Modal>
      )}
    </div>
  );
}

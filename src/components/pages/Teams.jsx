import { useEffect, useState } from 'react';
import { useApp } from '../../state/store';
import { teamsApi, usersApi } from '../../lib/api';
import { IconTeams, IconClose, IconTrash, IconUsers } from '../Icons';

function availableAnalystsForTeam(users, teamId) {
  return (users || []).filter((u) => u.role === 'user' && u.teamId !== teamId);
}

function Modal({ title, sub, onClose, children }) {
  return (
    <div className="checkout-overlay" onClick={onClose}>
      <div className="checkout-modal" onClick={(e) => e.stopPropagation()}>
        <div className="checkout-header">
          <div className="checkout-title-wrap">
            <div className="checkout-title">{title}</div>
            {sub && <div className="section-sub">{sub}</div>}
          </div>
          <button type="button" className="checkout-close-btn" onClick={onClose} aria-label="Close">
            <IconClose stroke="currentColor" />
          </button>
        </div>
        <div className="checkout-body">{children}</div>
      </div>
    </div>
  );
}

export default function Teams() {
  const { state, toast, refreshRoleData, isSolo } = useApp();
  const isAdmin = state.role === 'admin';

  const [teams, setTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modal, setModal] = useState(null); // { type: 'create'|'edit'|'members'|'delete', team?, teamId?, addMode? }
  const [form, setForm] = useState({ name: '', description: '', leaderId: '' });
  const [addMode, setAddMode] = useState('existing'); // 'existing' | 'create'
  const [addUserId, setAddUserId] = useState('');
  const [newAnalyst, setNewAnalyst] = useState({ name: '', email: '', roleTitle: 'Analyst', temporaryPassword: '' });
  const [moveTargets, setMoveTargets] = useState({});
  const [formErr, setFormErr] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const tRes = await teamsApi.list();
      setTeams(tRes.teams || []);
      if (isAdmin) {
        const uRes = await usersApi.list();
        setUsers(uRes.users || []);
      }
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not load teams.');
      toast(err.message || 'Could not load teams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => {
    setFormErr(null);
    setForm({ name: '', description: '', leaderId: '' });
    setModal({ type: 'create' });
  };

  const openEdit = (t) => {
    setFormErr(null);
    setForm({ name: t.name || '', description: t.description || '', leaderId: t.leader?.id || t.leaderId || '' });
    setModal({ type: 'edit', team: t });
  };

  const openMembers = (t, initialMode = 'existing') => {
    setFormErr(null);
    setAddUserId('');
    setNewAnalyst({ name: '', email: '', roleTitle: 'Analyst', temporaryPassword: '' });
    setAddMode(initialMode);
    setMoveTargets({});
    setModal({ type: 'members', teamId: t.id });
  };

  const createAndAddAnalyst = async (e, teamId) => {
    e.preventDefault();
    setFormErr(null);
    if (!newAnalyst.name.trim()) { setFormErr('Analyst name is required.'); return; }
    if (!/^\S+@\S+\.\S+$/.test(newAnalyst.email.trim())) { setFormErr('Enter a valid email address.'); return; }
    if (!newAnalyst.temporaryPassword || newAnalyst.temporaryPassword.length < 6) {
      setFormErr('Temporary password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    try {
      await usersApi.create({
        name: newAnalyst.name.trim(),
        email: newAnalyst.email.trim(),
        role: 'user',
        accountType: 'team',
        teamId,
        roleTitle: newAnalyst.roleTitle.trim() || 'Analyst',
        temporaryPassword: newAnalyst.temporaryPassword,
      });
      toast(`Added new analyst ${newAnalyst.name.trim()} to team.`);
      setNewAnalyst({ name: '', email: '', roleTitle: 'Analyst', temporaryPassword: '' });
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not create and add analyst.');
    } finally {
      setSaving(false);
    }
  };

  const submitTeamForm = async (e) => {
    e.preventDefault();
    setFormErr(null);
    if (!form.name.trim()) { setFormErr('Team name is required.'); return; }
    setSaving(true);
    try {
      if (modal.type === 'create') {
        await teamsApi.create({ name: form.name.trim(), description: form.description.trim(), leaderId: form.leaderId || null });
        toast(`Created team "${form.name.trim()}".`);
      } else {
        await teamsApi.update(modal.team.id, { name: form.name.trim(), description: form.description.trim(), leaderId: form.leaderId || null });
        toast(`Updated team "${form.name.trim()}".`);
      }
      setModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not save team.');
    } finally {
      setSaving(false);
    }
  };

  const addMember = async (teamId) => {
    if (!addUserId) return;
    setSaving(true);
    setFormErr(null);
    try {
      await teamsApi.addMember(teamId, addUserId);
      toast('Member added to team.');
      setAddUserId('');
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not add member.');
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (teamId, userId, name) => {
    setSaving(true);
    setFormErr(null);
    try {
      await teamsApi.removeMember(teamId, userId);
      toast(`Removed ${name} from team.`);
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not remove member.');
    } finally {
      setSaving(false);
    }
  };

  const moveMember = async (userId, targetTeamId, name) => {
    if (!targetTeamId) return;
    setSaving(true);
    setFormErr(null);
    try {
      await teamsApi.addMember(targetTeamId, userId);
      const targetTeam = teams.find((t) => t.id === targetTeamId);
      toast(`Moved ${name} to ${targetTeam?.name || 'team'}.`);
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not move member.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTeam = async (t) => {
    setSaving(true);
    setFormErr(null);
    try {
      await teamsApi.remove(t.id);
      toast(`Deleted team "${t.name}".`);
      setModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      const msg = err.message || 'Could not delete team.';
      setFormErr(msg);
      toast(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Teams</div>
        <div className="section-sub">Loading teams…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Teams</div>
        <div className="target-warn">{error}</div>
      </div>
    );
  }

  const activeTeamInModal = modal?.teamId ? teams.find((t) => t.id === modal.teamId) : null;
  const availableAnalysts = activeTeamInModal ? availableAnalystsForTeam(users, activeTeamInModal.id) : [];

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>Teams</div>
          <div className="section-sub">
            {isAdmin
              ? `${teams.length} team${teams.length === 1 ? '' : 's'} in the organization`
              : (teams.length > 0 ? 'Your assigned team & collaborators' : (isSolo() ? 'Solo workspace' : 'Team workspace'))}
          </div>
        </div>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <IconTeams stroke="currentColor" /> Create Team
          </button>
        )}
      </div>

      {teams.length === 0 ? (
        <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text-soft)' }}>
          {isAdmin
            ? 'No teams yet. Click "Create Team" to organize analysts into teams.'
            : (isSolo()
              ? 'You are in a Solo workspace — solo analysts work independently without a team.'
              : 'You are not assigned to any team yet. Contact your organization administrator.')}
        </div>
      ) : (
        <div className="grid grid-2">
          {teams.map((t) => (
            <div className="card team-card" key={t.id}>
              <div className="team-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="model-icon" style={{ margin: 0 }}><IconTeams /></div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{t.name}</div>
                    <div className="section-sub">Led by {t.leader ? t.leader.name : 'Unassigned'}</div>
                  </div>
                </div>
                {t.stats.pendingCert > 0 && <span className="pill pill-amber">{t.stats.pendingCert} pending cert</span>}
              </div>

              <p style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 14 }}>
                {t.description || 'No description provided.'}
              </p>

              <div className="queue-meta-row">
                <div><b>{t.stats.datasets}</b>Datasets</div>
                <div><b>{t.stats.completedAnalyses}</b>Analyses</div>
                <div><b>{t.stats.reports}</b>Reports</div>
                <div><b>{t.members.length}</b>Members</div>
              </div>

              <div style={{ marginBottom: isAdmin ? 14 : 0 }}>
                {t.members.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>No members assigned yet.</span>
                ) : (
                  t.members.map((m) => (
                    <span className="member-chip" key={m.id}>
                      <span className="avatar">{m.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}</span>
                      {m.name}
                    </span>
                  ))
                )}
              </div>

              {isAdmin && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => openMembers(t, availableAnalystsForTeam(users, t.id).length > 0 ? 'existing' : 'create')}>
                    <IconUsers stroke="currentColor" style={{ width: 13, height: 13 }} /> Add Analyst
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openMembers(t, 'existing')}>
                    Members ({t.members.length})
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(t)}>
                    Rename / Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => { setFormErr(null); setModal({ type: 'delete', team: t }); }}
                  >
                    <IconTrash stroke="currentColor" style={{ width: 13, height: 13 }} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {(modal?.type === 'create' || modal?.type === 'edit') && (
        <Modal
          title={modal.type === 'create' ? 'Create Team' : `Edit ${modal.team.name}`}
          sub="Organize analysts, set a team lead, and track team datasets and reports."
          onClose={() => setModal(null)}
        >
          <form className="checkout-form" onSubmit={submitTeamForm}>
            <div className="checkout-field">
              <label>Team Name</label>
              <input className="checkout-input" placeholder="Risk & Pricing" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="checkout-field">
              <label>Description</label>
              <input className="checkout-input" placeholder="Primary analytics focus" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="checkout-field">
              <label>Team Leader (optional)</label>
              <select className="checkout-input" value={form.leaderId} onChange={(e) => setForm({ ...form, leaderId: e.target.value })}>
                <option value="">No leader assigned</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
              </select>
            </div>
            {formErr && <div className="target-warn">{formErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : (modal.type === 'create' ? 'Create Team' : 'Save Changes')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'members' && activeTeamInModal && (
        <Modal
          title={`${activeTeamInModal.name} — Analysts & Members`}
          sub={`${activeTeamInModal.members.length} current member${activeTeamInModal.members.length === 1 ? '' : 's'}`}
          onClose={() => setModal(null)}
        >
          <div className="checkout-form">
            <div className="tabs" style={{ marginBottom: 4 }}>
              <button type="button" className={'tab-btn' + (addMode === 'existing' ? ' active' : '')} onClick={() => { setAddMode('existing'); setFormErr(null); }}>
                Assign Existing Analyst
              </button>
              <button type="button" className={'tab-btn' + (addMode === 'create' ? ' active' : '')} onClick={() => { setAddMode('create'); setFormErr(null); }}>
                Create New Analyst
              </button>
            </div>

            {addMode === 'existing' ? (
              <div className="checkout-field">
                <label>Select Analyst to Add</label>
                {availableAnalysts.length === 0 ? (
                  <div className="section-sub" style={{ padding: '6px 0' }}>
                    All existing analysts are already in this team. Switch to <b>Create New Analyst</b> above to create and add a new one.
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select className="checkout-input" value={addUserId} onChange={(e) => setAddUserId(e.target.value)}>
                      <option value="">Select analyst…</option>
                      {availableAnalysts.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.teamName ? `Currently in ${u.teamName}` : (u.accountType === 'solo' ? `Solo · ${u.email}` : `Unassigned · ${u.email}`)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!addUserId || saving}
                      onClick={() => addMember(activeTeamInModal.id)}
                    >
                      {saving ? 'Adding…' : 'Add'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={(e) => createAndAddAnalyst(e, activeTeamInModal.id)} className="checkout-form" style={{ gap: 10 }}>
                <div className="checkout-field-row">
                  <div className="checkout-field">
                    <label>Full Name</label>
                    <input className="checkout-input" placeholder="Riya Sharma" value={newAnalyst.name} onChange={(e) => setNewAnalyst({ ...newAnalyst, name: e.target.value })} />
                  </div>
                  <div className="checkout-field">
                    <label>Email</label>
                    <input className="checkout-input" type="email" placeholder="riya@company.com" value={newAnalyst.email} onChange={(e) => setNewAnalyst({ ...newAnalyst, email: e.target.value })} />
                  </div>
                </div>
                <div className="checkout-field-row">
                  <div className="checkout-field">
                    <label>Title</label>
                    <input className="checkout-input" placeholder="Analyst" value={newAnalyst.roleTitle} onChange={(e) => setNewAnalyst({ ...newAnalyst, roleTitle: e.target.value })} />
                  </div>
                  <div className="checkout-field">
                    <label>Temporary Password</label>
                    <input className="checkout-input" type="password" placeholder="Min 6 characters" value={newAnalyst.temporaryPassword} onChange={(e) => setNewAnalyst({ ...newAnalyst, temporaryPassword: e.target.value })} />
                  </div>
                </div>
                <div>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    {saving ? 'Creating…' : `Create & Add to ${activeTeamInModal.name}`}
                  </button>
                </div>
              </form>
            )}

            <div className="checkout-field">
              <label>Current Members</label>
              {activeTeamInModal.members.length === 0 ? (
                <div className="section-sub" style={{ padding: '8px 0' }}>No members in this team.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {activeTeamInModal.members.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{m.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{m.email}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        {teams.filter((ot) => ot.id !== activeTeamInModal.id).length > 0 && (
                          <>
                            <select
                              className="select-box"
                              style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }}
                              value={moveTargets[m.id] || ''}
                              onChange={(e) => setMoveTargets({ ...moveTargets, [m.id]: e.target.value })}
                            >
                              <option value="">Move to…</option>
                              {teams.filter((ot) => ot.id !== activeTeamInModal.id).map((ot) => (
                                <option key={ot.id} value={ot.id}>{ot.name}</option>
                              ))}
                            </select>
                            {moveTargets[m.id] && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={saving}
                                onClick={() => moveMember(m.id, moveTargets[m.id], m.name)}
                              >
                                Move
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={saving}
                          onClick={() => removeMember(activeTeamInModal.id, m.id, m.name)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {formErr && <div className="target-warn">{formErr}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Done</button>
            </div>
          </div>
        </Modal>
      )}

      {modal?.type === 'delete' && (
        <Modal
          title={`Delete "${modal.team.name}"?`}
          sub="Teams can only be deleted once they have 0 members."
          onClose={() => setModal(null)}
        >
          <div className="checkout-form">
            <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
              {modal.team.members.length > 0
                ? `This team currently has ${modal.team.members.length} member(s). Attempting deletion will block until those members are moved or removed.`
                : 'This team has 0 members and will be permanently removed.'}
            </p>
            {formErr && <div className="target-warn">{formErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={saving}
                onClick={() => handleDeleteTeam(modal.team)}
              >
                {saving ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../state/store';
import { usersApi, teamsApi } from '../../lib/api';
import { IconClose, IconSearch, IconTrash, IconLock, IconUsers } from '../Icons';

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

export default function Users() {
  const { state, toast, refreshRoleData } = useApp();
  const [users, setUsers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modal, setModal] = useState(null); // null | { type: 'add'|'edit'|'reset'|'delete', user? }
  const [form, setForm] = useState({ name: '', email: '', role: 'user', accountType: 'team', teamId: '', roleTitle: 'Analyst', temporaryPassword: '', status: 'active' });
  const [formErr, setFormErr] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [uRes, tRes] = await Promise.all([usersApi.list(), teamsApi.list()]);
      setUsers(uRes.users || []);
      setTeams(tRes.teams || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not load users.');
      toast(err.message || 'Could not load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeAdminsCount = useMemo(
    () => users.filter((u) => u.role === 'admin' && (u.status || 'active') === 'active').length,
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && (u.status || 'active') !== statusFilter) return false;
      if (teamFilter === 'unassigned' && u.teamId) return false;
      if (teamFilter !== 'all' && teamFilter !== 'unassigned' && u.teamId !== teamFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q)
        || u.email.toLowerCase().includes(q)
        || (u.teamName || '').toLowerCase().includes(q)
        || (u.roleTitle || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, teamFilter, statusFilter]);

  const openAdd = () => {
    setFormErr(null);
    setForm({
      name: '',
      email: '',
      role: 'user',
      accountType: 'team',
      teamId: '',
      roleTitle: 'Analyst',
      temporaryPassword: '',
      status: 'active',
    });
    setModal({ type: 'add' });
  };

  const openEdit = (u) => {
    setFormErr(null);
    setForm({
      name: u.name,
      email: u.email,
      role: u.role,
      accountType: u.accountType || 'team',
      teamId: u.teamId || '',
      roleTitle: u.roleTitle || (u.role === 'admin' ? 'Admin' : 'Analyst'),
      temporaryPassword: '',
      status: u.status || 'active',
    });
    setModal({ type: 'edit', user: u });
  };

  const openReset = (u) => {
    setFormErr(null);
    setForm({ ...form, temporaryPassword: '' });
    setModal({ type: 'reset', user: u });
  };

  const submitAdd = async (e) => {
    e.preventDefault();
    setFormErr(null);
    if (!form.name.trim()) { setFormErr('Name is required.'); return; }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) { setFormErr('Enter a valid email address.'); return; }
    if (!form.temporaryPassword || form.temporaryPassword.length < 6) {
      setFormErr('Temporary password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      await usersApi.create({
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        accountType: form.role === 'admin' ? 'team' : form.accountType,
        teamId: form.role === 'user' && form.accountType === 'team' ? (form.teamId || null) : null,
        roleTitle: form.roleTitle.trim() || undefined,
        temporaryPassword: form.temporaryPassword,
      });
      toast(`Created account for ${form.name.trim()}.`);
      setModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not create user.');
    } finally {
      setSaving(false);
    }
  };

  const submitEdit = async (e) => {
    e.preventDefault();
    setFormErr(null);
    const u = modal.user;
    if (!form.name.trim()) { setFormErr('Name is required.'); return; }

    setSaving(true);
    try {
      await usersApi.update(u.id, {
        name: form.name.trim(),
        role: form.role,
        accountType: form.role === 'admin' ? 'team' : form.accountType,
        teamId: form.role === 'user' && form.accountType === 'team' ? (form.teamId || null) : null,
        roleTitle: form.roleTitle.trim() || undefined,
        status: form.status,
      });
      toast(`Updated ${form.name.trim()}.`);
      setModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not update user.');
    } finally {
      setSaving(false);
    }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    setFormErr(null);
    if (!form.temporaryPassword || form.temporaryPassword.length < 6) {
      setFormErr('Temporary password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    try {
      await usersApi.resetPassword(modal.user.id, form.temporaryPassword);
      toast(`Temporary password set for ${modal.user.name}.`);
      setModal(null);
    } catch (err) {
      setFormErr(err.message || 'Could not reset password.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (u) => {
    const nextStatus = (u.status || 'active') === 'active' ? 'disabled' : 'active';
    try {
      await usersApi.update(u.id, { status: nextStatus });
      toast(`${u.name} marked as ${nextStatus}.`);
      await load();
      await refreshRoleData();
    } catch (err) {
      toast(err.message || 'Could not update status.');
    }
  };

  const confirmDelete = async () => {
    setSaving(true);
    setFormErr(null);
    try {
      await usersApi.remove(modal.user.id);
      toast(`Deleted ${modal.user.name}.`);
      setModal(null);
      await load();
      await refreshRoleData();
    } catch (err) {
      setFormErr(err.message || 'Could not delete user.');
      toast(err.message || 'Could not delete user.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Users</div>
        <div className="section-sub">Loading users…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="section-title" style={{ marginBottom: 2 }}>Users</div>
        <div className="target-warn">{error}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>Users</div>
          <div className="section-sub">{users.length} accounts · {teams.length} teams · {activeAdminsCount} active admin{activeAdminsCount === 1 ? '' : 's'}</div>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAdd}>
          <IconUsers stroke="currentColor" /> Add User
        </button>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div className="table-toolbar" style={{ marginBottom: 0 }}>
          <div className="table-search">
            <IconSearch />
            <input
              placeholder="Search name, email, or team…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="select-box" style={{ width: 'auto' }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="all">All Roles</option>
            <option value="user">Analyst</option>
            <option value="admin">Admin</option>
          </select>
          <select className="select-box" style={{ width: 'auto' }} value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
            <option value="all">All Teams</option>
            <option value="unassigned">Unassigned</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select className="select-box" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Team</th>
                <th>Status</th>
                <th>Created</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-faint)', padding: 28 }}>
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.id === state.authUser?.id;
                  const status = u.status || 'active';
                  const isLastActiveAdmin = u.role === 'admin' && status === 'active' && activeAdminsCount <= 1;
                  const lockDanger = isSelf || isLastActiveAdmin;

                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>
                            {u.name.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()}
                          </span>
                          <div>
                            <div style={{ fontWeight: 700 }}>
                              {u.name} {isSelf && <span className="pill pill-neutral" style={{ marginLeft: 4 }}>You</span>}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                              {u.role === 'admin'
                                ? 'Organization Admin'
                                : `${u.roleTitle || 'Analyst'} · ${u.accountType === 'solo' ? 'Solo' : 'Team'}`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <span className={'pill ' + (u.role === 'admin' ? 'pill-gradient' : 'pill-neutral')}>
                          {u.role === 'admin' ? 'Admin' : 'Analyst'}
                        </span>
                      </td>
                      <td>{u.teamName || '—'}</td>
                      <td>
                        <span className={'pill ' + (status === 'active' ? 'pill-emerald' : 'pill-rose')}>
                          {status === 'active' ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(u)}>
                            Edit
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openReset(u)} title="Set temporary password">
                            <IconLock stroke="currentColor" style={{ width: 13, height: 13 }} /> Reset
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={lockDanger}
                            title={isSelf ? 'Cannot disable your own account' : isLastActiveAdmin ? 'Cannot disable the last active admin' : ''}
                            onClick={() => toggleStatus(u)}
                          >
                            {status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={lockDanger}
                            title={isSelf ? 'Cannot delete your own account' : isLastActiveAdmin ? 'Cannot delete the last active admin' : 'Delete user'}
                            onClick={() => { setFormErr(null); setModal({ type: 'delete', user: u }); }}
                          >
                            <IconTrash stroke="currentColor" style={{ width: 13, height: 13 }} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modal?.type === 'add' && (
        <Modal title="Add Organization User" sub="The new user will be required to change their temporary password on first login." onClose={() => setModal(null)}>
          <form className="checkout-form" onSubmit={submitAdd}>
            <div className="checkout-field-row">
              <div className="checkout-field">
                <label>Full Name</label>
                <input className="checkout-input" placeholder="Aarav Mehta" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="checkout-field">
                <label>Email</label>
                <input className="checkout-input" type="email" placeholder="aarav@company.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
            </div>
            <div className="checkout-field-row">
              <div className="checkout-field">
                <label>Role</label>
                <select className="checkout-input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, roleTitle: e.target.value === 'admin' ? 'Admin' : 'Analyst' })}>
                  <option value="user">Analyst</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="checkout-field">
                <label>Title</label>
                <input className="checkout-input" placeholder="Data Analyst" value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} />
              </div>
            </div>
            {form.role === 'user' && (
              <div className="checkout-field-row">
                <div className="checkout-field">
                  <label>Workspace Mode</label>
                  <select className="checkout-input" value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value })}>
                    <option value="team">Team</option>
                    <option value="solo">Solo</option>
                  </select>
                </div>
                {form.accountType === 'team' && (
                  <div className="checkout-field">
                    <label>Assign Team (optional)</label>
                    <select className="checkout-input" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
                      <option value="">Unassigned</option>
                      {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}
            <div className="checkout-field">
              <label>Temporary Password</label>
              <input className="checkout-input" type="password" placeholder="Min 6 characters" value={form.temporaryPassword} onChange={(e) => setForm({ ...form, temporaryPassword: e.target.value })} />
            </div>
            {formErr && <div className="target-warn">{formErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create User'}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'edit' && (
        <Modal title={`Edit ${modal.user.name}`} sub={modal.user.email} onClose={() => setModal(null)}>
          {(() => {
            const isSelf = modal.user.id === state.authUser?.id;
            const isLastActiveAdmin = modal.user.role === 'admin' && (modal.user.status || 'active') === 'active' && activeAdminsCount <= 1;
            const lockPrivilege = isSelf || isLastActiveAdmin;
            return (
              <form className="checkout-form" onSubmit={submitEdit}>
                <div className="checkout-field-row">
                  <div className="checkout-field">
                    <label>Full Name</label>
                    <input className="checkout-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </div>
                  <div className="checkout-field">
                    <label>Role Title</label>
                    <input className="checkout-input" value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} />
                  </div>
                </div>
                <div className="checkout-field-row">
                  <div className="checkout-field">
                    <label>Role</label>
                    <select className="checkout-input" disabled={lockPrivilege} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                      <option value="user">Analyst</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="checkout-field">
                    <label>Status</label>
                    <select className="checkout-input" disabled={lockPrivilege} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                      <option value="active">Active</option>
                      <option value="disabled">Disabled</option>
                    </select>
                  </div>
                </div>
                {lockPrivilege && (
                  <div className="section-sub" style={{ color: 'var(--amber)' }}>
                    {isSelf ? 'You cannot demote or disable your own administrator account.' : 'Cannot demote or disable the last active admin.'}
                  </div>
                )}
                {form.role === 'user' && (
                  <div className="checkout-field-row">
                    <div className="checkout-field">
                      <label>Workspace Mode</label>
                      <select className="checkout-input" value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value })}>
                        <option value="team">Team</option>
                        <option value="solo">Solo</option>
                      </select>
                    </div>
                    {form.accountType === 'team' && (
                      <div className="checkout-field">
                        <label>Team Assignment</label>
                        <select className="checkout-input" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
                          <option value="">Unassigned</option>
                          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                )}
                {formErr && <div className="target-warn">{formErr}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</button>
                </div>
              </form>
            );
          })()}
        </Modal>
      )}

      {modal?.type === 'reset' && (
        <Modal title="Reset Password" sub={`Set a temporary password for ${modal.user.name} (${modal.user.email}).`} onClose={() => setModal(null)}>
          <form className="checkout-form" onSubmit={submitReset}>
            <div className="checkout-field">
              <label>New Temporary Password</label>
              <input
                className="checkout-input"
                type="password"
                placeholder="Min 6 characters"
                value={form.temporaryPassword}
                onChange={(e) => setForm({ ...form, temporaryPassword: e.target.value })}
              />
            </div>
            <div className="section-sub">The user will be prompted to set a personal password on next login.</div>
            {formErr && <div className="target-warn">{formErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Updating…' : 'Set Temporary Password'}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'delete' && (
        <Modal title="Delete Account?" sub={`Permanently delete ${modal.user.name} (${modal.user.email})?`} onClose={() => setModal(null)}>
          <div className="checkout-form">
            <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
              This deletes the user's account and detaches them from any team. Datasets and reports they created remain stored in the database unless removed separately.
            </p>
            {formErr && <div className="target-warn">{formErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={saving} onClick={confirmDelete}>
                {saving ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

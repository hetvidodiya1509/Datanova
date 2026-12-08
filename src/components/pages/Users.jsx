import { useEffect, useState } from 'react';
import { useApp } from '../../state/store';
import { usersApi } from '../../lib/api';

export default function Users() {
  const { toast } = useApp();
  const [users, setUsers] = useState([]);
  const [teamCount, setTeamCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    usersApi.list()
      .then(({ users }) => {
        if (cancelled) return;
        setUsers(users);
        setTeamCount(new Set(users.map((u) => u.teamId).filter(Boolean)).size);
      })
      .catch((err) => {
        if (cancelled) return;
        // /api/users is admin-only — a non-admin landing here gets a 403 from the backend
        setError(err.message);
        toast(err.message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [toast]);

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
      <div className="section-title" style={{ marginBottom: 2 }}>Users</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>{users.length} people across {teamCount} teams</div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead><tr><th>Name</th><th>Email</th><th>Team</th><th>Role</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>
                      {u.name.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()}
                    </span>
                    <span style={{ fontWeight: 700 }}>{u.name}</span>
                  </div>
                </td>
                <td>{u.email}</td>
                <td>{u.teamName || '—'}</td>
                <td><span className="pill pill-neutral">{u.roleTitle}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

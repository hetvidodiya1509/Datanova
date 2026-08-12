import { useApp } from '../../state/store';

export default function Users() {
  const { state, findTeam } = useApp();
  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Users</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>{state.users.length} people across {state.teams.length} teams</div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead><tr><th>Name</th><th>Email</th><th>Team</th><th>Role</th></tr></thead>
          <tbody>
            {state.users.map((u) => (
              <tr key={u.id}>
                <td style={{ fontWeight: 700 }}>{u.name}</td>
                <td>{u.email}</td>
                <td>{(findTeam(u.teamId) || {}).name || '—'}</td>
                <td><span className="pill pill-neutral">{u.roleTitle}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

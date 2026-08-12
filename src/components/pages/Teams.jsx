import { useApp } from '../../state/store';
import { IconTeams } from '../Icons';

export default function Teams() {
  const { state, findUser, teamMembers } = useApp();
  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Teams</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>{state.teams.length} teams in the organization</div>
      <div className="grid grid-2">
        {state.teams.map((t) => {
          const leader = findUser(t.leaderId);
          const members = teamMembers(t.id);
          return (
            <div className="card team-card" key={t.id}>
              <div className="team-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="model-icon" style={{ margin: 0 }}><IconTeams /></div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{t.name}</div>
                    <div className="section-sub">Led by {leader ? leader.name : '—'}</div>
                  </div>
                </div>
                {t.stats.pendingCert > 0 && <span className="pill pill-amber">{t.stats.pendingCert} pending cert</span>}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 14 }}>{t.description}</p>
              <div className="queue-meta-row">
                <div><b>{t.stats.datasets}</b>Datasets</div>
                <div><b>{t.stats.completedAnalyses}</b>Analyses</div>
                <div><b>{t.stats.reports}</b>Reports</div>
                <div><b>{members.length}</b>Members</div>
              </div>
              <div>
                {members.map((m) => (
                  <span className="member-chip" key={m.id}>
                    <span className="avatar">{m.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}</span>
                    {m.name}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

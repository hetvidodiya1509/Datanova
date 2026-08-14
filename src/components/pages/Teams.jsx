import { useEffect, useState } from 'react';
import { useApp } from '../../state/store';
import { teamsApi } from '../../lib/api';
import { IconTeams } from '../Icons';

export default function Teams() {
  const { toast } = useApp();
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    teamsApi.list()
      .then(({ teams }) => { if (!cancelled) setTeams(teams); })
      .catch((err) => { if (!cancelled) { setError(err.message); toast(err.message); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [toast]);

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

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Teams</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>{teams.length} teams in the organization</div>
      {teams.length === 0 ? (
        <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-soft)' }}>
          No teams yet. An admin can create one from Settings.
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
                    <div className="section-sub">Led by {t.leader ? t.leader.name : '—'}</div>
                  </div>
                </div>
                {t.stats.pendingCert > 0 && <span className="pill pill-amber">{t.stats.pendingCert} pending cert</span>}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 14 }}>{t.description}</p>
              <div className="queue-meta-row">
                <div><b>{t.stats.datasets}</b>Datasets</div>
                <div><b>{t.stats.completedAnalyses}</b>Analyses</div>
                <div><b>{t.stats.reports}</b>Reports</div>
                <div><b>{t.members.length}</b>Members</div>
              </div>
              <div>
                {t.members.map((m) => (
                  <span className="member-chip" key={m.id}>
                    <span className="avatar">{m.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}</span>
                    {m.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import { useApp } from '../../state/store';
import { IconTemplates, IconCheck } from '../Icons';

export default function Templates() {
  const { state, dispatch, toast } = useApp();
  const isAdmin = state.role === 'admin';
  const templates = isAdmin ? state.templates : state.templates.filter((t) => t.published);

  const apply = (tpl) => {
    dispatch({ type: 'SELECT_TEMPLATE', id: tpl.id });
    if (state.columns.includes(tpl.suggestedTarget)) {
      dispatch({ type: 'SET_TARGET_COLUMN', col: tpl.suggestedTarget });
    }
    toast(`Applied "${tpl.name}" template.`);
  };

  return (
    <div>
      <div className="section-title" style={{ marginBottom: 2 }}>Templates</div>
      <div className="section-sub" style={{ marginBottom: 16 }}>{isAdmin ? 'Manage the templates available to analysts.' : 'Start from a proven recipe for a common classification problem.'}</div>
      <div className="grid grid-3">
        {templates.map((t) => (
          <div className="card tpl-card" key={t.id}>
            <div className="tpl-card-head">
              <div className="model-icon" style={{ margin: 0 }}><IconTemplates /></div>
              {state.selectedTemplateId === t.id && <span className="pill pill-emerald"><IconCheck style={{ width: 11, height: 11 }} />Applied</span>}
              {isAdmin && !t.published && <span className="pill pill-amber">Draft</span>}
            </div>
            <div className="model-name">{t.name}</div>
            <div className="model-desc">{t.description}</div>
            <div className="reason-box" style={{ marginBottom: 12 }}>
              <b>Recommended model:</b> {t.recommendedModel}<br />
              <b>Suggested target:</b> {t.suggestedTarget}<br />
              {t.notes}
            </div>
            {!isAdmin && <button className="btn btn-secondary" style={{ width: '100%' }} onClick={() => apply(t)}>Use this template</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

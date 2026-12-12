import { useState } from 'react';
import { useApp } from '../../state/store';
import { ALL_MODELS } from '../../lib/ml';
import { IconTemplates, IconCheck, IconClose, IconTrash, IconSparkle } from '../Icons';

export default function Templates() {
  const { state, dispatch, toast } = useApp();
  const isAdmin = state.role === 'admin';
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    recommendedModel: 'Random Forest',
    suggestedTarget: state.targetColumn || '',
    notes: '',
  });
  const [formErr, setFormErr] = useState(null);

  if (isAdmin) {
    return (
      <div className="card">
        <div className="empty-state">
          <h3>Analyst Templates</h3>
          <p>Templates are managed by analysts inside their workspace.</p>
        </div>
      </div>
    );
  }

  const templates = state.templates.filter((t) => t.published !== false);

  const apply = (tpl) => {
    dispatch({ type: 'SELECT_TEMPLATE', id: tpl.id });
    if (tpl.suggestedTarget && state.columns.includes(tpl.suggestedTarget)) {
      dispatch({ type: 'SET_TARGET_COLUMN', col: tpl.suggestedTarget });
    }
    toast(`Applied "${tpl.name}" template.`);
  };

  const openCreate = () => {
    setFormErr(null);
    setForm({
      name: '',
      description: '',
      recommendedModel: state.bestModel?.name || 'Random Forest',
      suggestedTarget: state.targetColumn || '',
      notes: '',
    });
    setShowCreate(true);
  };

  const submitCreate = (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setFormErr('Template name is required.'); return; }
    if (!form.description.trim()) { setFormErr('Add a short description.'); return; }
    dispatch({
      type: 'ADD_CUSTOM_TEMPLATE',
      template: {
        name: form.name.trim(),
        description: form.description.trim(),
        recommendedModel: form.recommendedModel || 'Random Forest',
        suggestedTarget: form.suggestedTarget.trim() || 'target',
        notes: form.notes.trim() || 'Custom analyst workflow template.',
      },
    });
    setShowCreate(false);
    toast(`Saved template "${form.name.trim()}".`);
  };

  const deleteCustom = (t) => {
    dispatch({ type: 'DELETE_CUSTOM_TEMPLATE', id: t.id });
    toast(`Deleted template "${t.name}".`);
  };

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>Templates</div>
          <div className="section-sub">Start from a proven recipe or save your own column &amp; model configuration.</div>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <IconSparkle stroke="currentColor" style={{ width: 14, height: 14 }} /> Create Template
        </button>
      </div>

      <div className="grid grid-3">
        {templates.map((t) => (
          <div className="card tpl-card" key={t.id}>
            <div className="tpl-card-head">
              <div className="model-icon" style={{ margin: 0 }}><IconTemplates /></div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {!t.isBuiltin && <span className="pill pill-neutral">Custom</span>}
                {state.selectedTemplateId === t.id && (
                  <span className="pill pill-emerald"><IconCheck style={{ width: 11, height: 11 }} />Applied</span>
                )}
              </div>
            </div>
            <div className="model-name">{t.name}</div>
            <div className="model-desc">{t.description}</div>
            <div className="reason-box" style={{ marginBottom: 12 }}>
              <b>Recommended model:</b> {t.recommendedModel}<br />
              <b>Suggested target:</b> {t.suggestedTarget}<br />
              {t.notes}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => apply(t)}>
                Use this template
              </button>
              {!t.isBuiltin && (
                <button type="button" className="btn btn-danger btn-sm" title="Delete custom template" onClick={() => deleteCustom(t)}>
                  <IconTrash stroke="currentColor" style={{ width: 13, height: 13 }} /> Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="checkout-overlay" onClick={() => setShowCreate(false)}>
          <div className="checkout-modal" onClick={(e) => e.stopPropagation()}>
            <div className="checkout-header">
              <div className="checkout-title-wrap">
                <div className="checkout-title">Create Custom Template</div>
                <div className="section-sub">Save a reusable model &amp; target recipe for future datasets</div>
              </div>
              <button type="button" className="checkout-close-btn" onClick={() => setShowCreate(false)} aria-label="Close">
                <IconClose stroke="currentColor" />
              </button>
            </div>
            <div className="checkout-body">
              <form className="checkout-form" onSubmit={submitCreate}>
                <div className="checkout-field">
                  <label>Template Name</label>
                  <input className="checkout-input" placeholder="e.g. Credit Card Fraud Triage" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="checkout-field">
                  <label>Description</label>
                  <input className="checkout-input" placeholder="What problem does this template solve?" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="checkout-field-row">
                  <div className="checkout-field">
                    <label>Recommended Model</label>
                    <select className="checkout-input" value={form.recommendedModel} onChange={(e) => setForm({ ...form, recommendedModel: e.target.value })}>
                      {ALL_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="checkout-field">
                    <label>Suggested Target Column</label>
                    <input className="checkout-input" placeholder="e.g. defaulted" value={form.suggestedTarget} onChange={(e) => setForm({ ...form, suggestedTarget: e.target.value })} />
                  </div>
                </div>
                <div className="checkout-field">
                  <label>Notes</label>
                  <textarea className="checkout-input" rows={2} placeholder="Feature tips or preparation notes…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </div>
                {formErr && <div className="target-warn">{formErr}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Save Template</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

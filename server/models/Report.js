import mongoose from 'mongoose';

const reportSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['pdf', 'dashboard'], default: 'dashboard' },
    title: { type: String, default: '', trim: true },

    dataset: { type: mongoose.Schema.Types.ObjectId, ref: 'Dataset', required: true },
    datasetName: { type: String, default: '' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    // Different chart/grid arrangements — purely visual, same underlying data.
    layoutTemplate: { type: String, enum: ['classic', 'compact', 'wide'], default: 'classic' },

    targetColumn: { type: String, default: null },
    modelName: { type: String, default: null },
    mainResult: { type: String, default: null },
    metrics: { type: mongoose.Schema.Types.Mixed, default: null },
    narrative: { type: [String], default: [] },
    cleaningSummary: { type: mongoose.Schema.Types.Mixed, default: null },

    // All computed client-side and saved as-is, so re-viewing the report is instant.
    kpis: { type: mongoose.Schema.Types.Mixed, default: [] },       // [{ label, value }]
    charts: { type: mongoose.Schema.Types.Mixed, default: [] },     // [{ type, title, data, ... }]
    insights: { type: [String], default: [] },                     // plain-English bullet sentences

    approvalStatus: { type: String, enum: ['draft', 'pending', 'approved', 'rejected'], default: 'draft' },
    reviewNote: { type: String, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

reportSchema.methods.toFull = function () {
  return {
    id: this._id,
    type: this.type || 'dashboard',
    title: this.title || '',
    dataset: this.dataset,
    datasetName: this.datasetName || '',
    owner: this.owner,
    teamId: this.teamId,
    layoutTemplate: this.layoutTemplate,
    targetColumn: this.targetColumn,
    modelName: this.modelName,
    mainResult: this.mainResult,
    metrics: this.metrics,
    narrative: this.narrative || [],
    cleaningSummary: this.cleaningSummary,
    kpis: this.kpis,
    charts: this.charts,
    insights: this.insights,
    approvalStatus: this.approvalStatus || 'draft',
    reviewNote: this.reviewNote || null,
    reviewedBy: this.reviewedBy || null,
    reviewedAt: this.reviewedAt || null,
    submittedAt: this.submittedAt || null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export default mongoose.model('Report', reportSchema);

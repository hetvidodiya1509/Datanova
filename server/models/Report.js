import mongoose from 'mongoose';

const reportSchema = new mongoose.Schema(
  {
    dataset: { type: mongoose.Schema.Types.ObjectId, ref: 'Dataset', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    // Different chart/grid arrangements — purely visual, same underlying data.
    layoutTemplate: { type: String, enum: ['classic', 'compact', 'wide'], default: 'classic' },

    targetColumn: { type: String, default: null },

    // All computed client-side (same pattern as the cleaning pipeline / ML
    // training) and saved as-is, so re-viewing the report is instant and
    // doesn't require re-crunching the dataset every time.
    kpis: { type: mongoose.Schema.Types.Mixed, default: [] },       // [{ label, value }]
    charts: { type: mongoose.Schema.Types.Mixed, default: [] },     // [{ type, title, data, ... }]
    insights: { type: [String], default: [] },                     // plain-English bullet sentences
  },
  { timestamps: true }
);

reportSchema.methods.toFull = function () {
  return {
    id: this._id,
    dataset: this.dataset,
    owner: this.owner,
    teamId: this.teamId,
    layoutTemplate: this.layoutTemplate,
    targetColumn: this.targetColumn,
    kpis: this.kpis,
    charts: this.charts,
    insights: this.insights,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export default mongoose.model('Report', reportSchema);

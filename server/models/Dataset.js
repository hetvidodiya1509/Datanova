import mongoose from 'mongoose';

const datasetSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    fileName: { type: String, required: true, trim: true },

    // Mixed/Array types below because CSV shape is user-defined —
    // columns and row keys vary per upload, so we can't fix a strict schema.
    columns: { type: [String], default: [] },
    dtypes: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Only the CLEANED dataset is persisted — the original raw upload is
    // never sent to the backend or stored. `before` below keeps a record
    // of what the raw data looked like (counts only) for reporting purposes.
    data: { type: mongoose.Schema.Types.Mixed, default: [] },

    // Snapshot taken right after cleaning finishes but before scaling /
    // outlier-capping — still real, human-readable values. Reports/Visual
    // Reports use this instead of `data`, since `data` may be z-scored.
    preScaleData: { type: mongoose.Schema.Types.Mixed, default: [] },
    preScaleColumns: { type: [String], default: [] },

    targetColumn: { type: String, default: null },

    before: {
      missing: { type: Number, default: 0 },
      duplicates: { type: Number, default: 0 },
    },

    cleaningStatus: { type: mongoose.Schema.Types.Mixed, default: {} },
    cleaningDetails: { type: mongoose.Schema.Types.Mixed, default: {} },

    trainedModels: { type: mongoose.Schema.Types.Mixed, default: [] },
    bestModel: { type: mongoose.Schema.Types.Mixed, default: null },
    featureCols: { type: [String], default: [] },
    classes: { type: mongoose.Schema.Types.Mixed, default: null },
    trainedOnRows: { type: Number, default: 0 },

    certification: {
      status: { type: String, enum: ['draft', 'pending', 'certified', 'rejected'], default: 'draft' },
      rejectionReason: { type: String, default: null },
      reviewNote: { type: String, default: null },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      submittedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

// Lightweight summary for list views — never sends full row data over the wire
// just to render a table of "your datasets".
datasetSchema.methods.toSummary = function () {
  const rowCount = Array.isArray(this.data) ? this.data.length : 0;
  const colCount = Array.isArray(this.columns) ? this.columns.length : 0;
  const totalCells = rowCount * Math.max(1, colCount);
  const missing = this.before?.missing || 0;
  const missingPct = totalCells > 0 ? Number(((missing / totalCells) * 100).toFixed(1)) : 0;
  return {
    id: this._id,
    owner: this.owner,
    teamId: this.teamId || null,
    fileName: this.fileName,
    rows: rowCount,
    cols: colCount,
    missing,
    missingPct,
    duplicates: this.before?.duplicates || 0,
    targetColumn: this.targetColumn,
    cleaningStatus: this.cleaningStatus || {},
    certification: this.certification,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

// Full record — used when loading a dataset back into the app to resume work.
datasetSchema.methods.toFull = function () {
  return {
    id: this._id,
    owner: this.owner,
    teamId: this.teamId,
    fileName: this.fileName,
    columns: this.columns,
    dtypes: this.dtypes,
    data: this.data,
    preScaleData: this.preScaleData,
    preScaleColumns: this.preScaleColumns,
    targetColumn: this.targetColumn,
    before: this.before,
    cleaningStatus: this.cleaningStatus,
    cleaningDetails: this.cleaningDetails,
    trainedModels: this.trainedModels,
    bestModel: this.bestModel,
    featureCols: this.featureCols,
    classes: this.classes,
    trainedOnRows: this.trainedOnRows,
    certification: this.certification,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export default mongoose.model('Dataset', datasetSchema);

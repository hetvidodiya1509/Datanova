import mongoose from 'mongoose';

const analysisRequestSchema = new mongoose.Schema(
  {
    dataset: { type: mongoose.Schema.Types.ObjectId, ref: 'Dataset', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    // Templates are currently a list in the frontend (not their own DB collection),
    // so we store the id/name alongside targetColumn, requestedModel and purposeNote.
    templateId: { type: String, default: null },
    templateName: { type: String, default: null },
    targetColumn: { type: String, default: null },
    requestedModel: { type: String, default: null },
    purposeNote: { type: String, default: '' },

    // Completed analysis summary + linked Report & Visual Dashboard sent for Admin approval
    pdfReport: { type: mongoose.Schema.Types.ObjectId, ref: 'Report', default: null },
    visualReport: { type: mongoose.Schema.Types.ObjectId, ref: 'Report', default: null },
    modelName: { type: String, default: null },
    mainResult: { type: String, default: null },
    metrics: { type: mongoose.Schema.Types.Mixed, default: null },
    trainedOnRows: { type: Number, default: 0 },
    submittedAt: { type: Date, default: Date.now },

    priority: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Medium' },
    reviewNotes: { type: String, default: '' },

    status: { type: String, enum: ['pending', 'approved', 'rejected', 'completed'], default: 'pending' },
    rejectionReason: { type: String, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('AnalysisRequest', analysisRequestSchema);

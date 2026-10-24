import mongoose from 'mongoose';

const analysisRequestSchema = new mongoose.Schema(
  {
    dataset: { type: mongoose.Schema.Types.ObjectId, ref: 'Dataset', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    // Templates are currently a hardcoded list in the frontend (not their own
    // DB collection yet), so we just store the id/name the user picked rather
    // than a ref.
    templateId: { type: String, default: null },
    templateName: { type: String, default: null },

    priority: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Medium' },
    reviewNotes: { type: String, default: '' },

    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    rejectionReason: { type: String, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('AnalysisRequest', analysisRequestSchema);

import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, default: '', trim: true },
    leaderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Placeholder stats until Datasets/Analyses/Reports collections exist.
    // Kept here so the frontend UI (team cards) has something to render;
    // will be wired to real counts once those features are built.
    stats: {
      datasets: { type: Number, default: 0 },
      pendingCert: { type: Number, default: 0 },
      completedAnalyses: { type: Number, default: 0 },
      reports: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

teamSchema.methods.toSafeObject = function () {
  return {
    id: this._id,
    name: this.name,
    description: this.description,
    leaderId: this.leaderId,
    stats: this.stats,
  };
};

export default mongoose.model('Team', teamSchema);

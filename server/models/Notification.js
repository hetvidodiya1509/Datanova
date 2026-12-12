import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    tone: { type: String, enum: ['info', 'ok', 'warn', 'danger'], default: 'info' },
    category: { type: String, enum: ['certification', 'approval', 'system'], default: 'system' },
    targetPage: { type: String, default: null },
    refId: { type: String, default: null },
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

notificationSchema.methods.toClient = function () {
  return {
    id: String(this._id),
    title: this.title,
    message: this.message,
    tone: this.tone || 'info',
    category: this.category || 'system',
    targetPage: this.targetPage || null,
    refId: this.refId || null,
    read: Boolean(this.read),
    server: true,
    ts: this.updatedAt ? new Date(this.updatedAt).getTime() : (this.createdAt ? new Date(this.createdAt).getTime() : Date.now()),
  };
};

export default mongoose.model('Notification', notificationSchema);

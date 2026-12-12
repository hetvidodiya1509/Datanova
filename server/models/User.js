import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 4 },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    accountType: { type: String, enum: ['solo', 'team'], default: 'solo' },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    roleTitle: { type: String, default: 'Analyst', trim: true }, // e.g. 'Analyst', 'Team Leader'
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    mustChangePassword: { type: Boolean, default: false },
    plan: { type: String, enum: ['free', 'pro', 'enterprise'], default: 'free' },
    planExpiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

// Never send the password hash back in API responses
userSchema.methods.toSafeObject = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    accountType: this.accountType,
    teamId: this.teamId || null,
    roleTitle: this.roleTitle,
    status: this.status || 'active',
    mustChangePassword: Boolean(this.mustChangePassword),
    plan: this.plan || 'free',
    planExpiresAt: this.planExpiresAt || null,
    createdAt: this.createdAt,
  };
};

export default mongoose.model('User', userSchema);

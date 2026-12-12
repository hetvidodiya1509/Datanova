import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { connectDB } from './config/db.js';
import authRoutes from './routes/auth.js';
import teamRoutes from './routes/teams.js';
import userRoutes from './routes/users.js';
import datasetRoutes from './routes/datasets.js';
import analysisRequestRoutes from './routes/analysisRequests.js';
import reportRoutes from './routes/reports.js';
import notificationRoutes from './routes/notifications.js';
import aiRoutes from './routes/ai.js';
import paymentRoutes from './routes/payments.js';

const app = express();

const allowedOrigins = process.env.NODE_ENV === 'production'
  ? [process.env.CLIENT_URL].filter(Boolean)
  : Array.from(new Set([process.env.CLIENT_URL, 'http://localhost:5174', 'http://localhost:5173'].filter(Boolean)));

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
// Default 100kb limit is way too small for CSV data — raised to 25mb.
// If you're regularly uploading larger files than that, the ML microservice
// step (planned) will be a better home for large-dataset handling than Mongo.
app.use(express.json({ limit: '25mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/users', userRoutes);
app.use('/api/datasets', datasetRoutes);
app.use('/api/analysis-requests', analysisRequestRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/payments', paymentRoutes);

app.get('/api/health', (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Datanova server running on http://localhost:${PORT}`);
    // Shows which Gemini model is active (never prints the key itself).
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash (default — GEMINI_MODEL not set in .env)';
    console.log(process.env.GEMINI_API_KEY
      ? `Gemini enabled — model: ${model}`
      : 'Gemini disabled — GEMINI_API_KEY not set in .env (reports use the built-in text)');
  });
});

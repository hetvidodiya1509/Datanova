import express from 'express';
import AnalysisRequest from '../models/AnalysisRequest.js';
import Dataset from '../models/Dataset.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

// POST /api/analysis-requests — request permission to train on a dataset.
// Only allowed once the dataset is actually certified.
router.post('/', requireAuth, async (req, res) => {
  try {
    const { datasetId, templateId, templateName } = req.body;
    if (!datasetId) return res.status(400).json({ message: 'datasetId is required.' });

    const dataset = await Dataset.findById(datasetId);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You can only request analysis on your own datasets.' });
    }
    if (dataset.certification.status !== 'certified') {
      return res.status(400).json({ message: 'This dataset must be certified before requesting analysis.' });
    }

    const user = await User.findById(req.userId);

    const request = await AnalysisRequest.create({
      dataset: dataset._id,
      owner: req.userId,
      teamId: user?.teamId || null,
      templateId: templateId || null,
      templateName: templateName || null,
      priority: 'Medium',
      status: 'pending',
    });

    res.status(201).json({ request });
  } catch (err) {
    console.error('Create analysis request error:', err.message);
    res.status(500).json({ message: 'Could not submit analysis request.' });
  }
});

// GET /api/analysis-requests/mine — current user's own request history/status
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const requests = await AnalysisRequest.find({ owner: req.userId }).sort({ createdAt: -1 }).populate('dataset', 'fileName');
    res.json({
      requests: requests.map((r) => ({
        id: r._id,
        datasetId: r.dataset?._id,
        datasetName: r.dataset?.fileName,
        templateName: r.templateName,
        priority: r.priority,
        reviewNotes: r.reviewNotes,
        status: r.status,
        rejectionReason: r.rejectionReason,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not load your analysis requests.' });
  }
});

// GET /api/analysis-requests — admin only, full queue
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const requests = await AnalysisRequest.find()
      .sort({ createdAt: -1 })
      .populate('owner', 'name')
      .populate('teamId', 'name')
      .populate('dataset', 'fileName');

    res.json({
      requests: requests.map((r) => ({
        id: r._id,
        name: r.dataset?.fileName || 'Unknown dataset',
        owner: r.owner?.name || 'Unknown',
        team: r.teamId?.name || '—',
        templateName: r.templateName,
        priority: r.priority,
        reviewNotes: r.reviewNotes,
        status: r.status,
        rejectionReason: r.rejectionReason,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not load analysis request queue.' });
  }
});

// PUT /api/analysis-requests/:id/decision — admin only. Approve or reject.
router.put('/:id/decision', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status, reason } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'status must be "approved" or "rejected".' });
    }
    if (status === 'rejected' && !reason) {
      return res.status(400).json({ message: 'A rejection reason is required.' });
    }

    const request = await AnalysisRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: 'Request not found.' });

    request.status = status;
    request.rejectionReason = status === 'rejected' ? reason : null;
    await request.save();

    res.json({ request });
  } catch (err) {
    res.status(500).json({ message: 'Could not record decision.' });
  }
});

// PUT /api/analysis-requests/:id/notes — admin only. Set priority/reviewNotes without deciding yet.
router.put('/:id/notes', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { priority, reviewNotes } = req.body;
    const request = await AnalysisRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: 'Request not found.' });

    if (priority !== undefined) request.priority = priority;
    if (reviewNotes !== undefined) request.reviewNotes = reviewNotes;
    await request.save();

    res.json({ request });
  } catch (err) {
    res.status(500).json({ message: 'Could not update request.' });
  }
});

export default router;

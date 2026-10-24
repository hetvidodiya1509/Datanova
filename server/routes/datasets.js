import express from 'express';
import Dataset from '../models/Dataset.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import Report from '../models/Report.js';
import AnalysisRequest from '../models/AnalysisRequest.js';

const router = express.Router();

// GET /api/datasets/certification/queue — admin only. Full queue view,
// with owner + team names attached so the UI doesn't need extra lookups.
// Must be declared BEFORE the /:id route below, or Express will try to
// treat "certification" as an :id value.
router.get('/certification/queue', requireAuth, requireAdmin, async (req, res) => {
  try {
    const datasets = await Dataset.find({ 'certification.status': { $in: ['pending', 'certified', 'rejected'] } })
      .sort({ 'certification.submittedAt': -1 })
      .populate('owner', 'name')
      .populate('teamId', 'name');

    const queue = datasets.map((d) => ({
      id: d._id,
      name: d.fileName,
      owner: d.owner?.name || 'Unknown',
      team: d.teamId?.name || '—',
      rows: Array.isArray(d.data) ? d.data.length : 0,
      cols: d.columns.length,
      missing: d.before.missing,
      duplicates: d.before.duplicates,
      status: d.certification.status,
      rejectionReason: d.certification.rejectionReason,
      submittedAt: d.certification.submittedAt,
    }));

    res.json({ queue });
  } catch (err) {
    res.status(500).json({ message: 'Could not load certification queue.' });
  }
});

// PUT /api/datasets/:id/certification/decision — admin only. Approve or reject.
router.put('/:id/certification/decision', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status, reason } = req.body;
    if (!['certified', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'status must be "certified" or "rejected".' });
    }
    if (status === 'rejected' && !reason) {
      return res.status(400).json({ message: 'A rejection reason is required.' });
    }

    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });

    dataset.certification.status = status;
    dataset.certification.rejectionReason = status === 'rejected' ? reason : null;
    await dataset.save();

    res.json({ dataset: dataset.toFull() });
  } catch (err) {
    res.status(500).json({ message: 'Could not record certification decision.' });
  }
});

// POST /api/datasets — save a dataset AFTER it's been through the cleaning
// pipeline. We only persist the cleaned `data`, never the raw upload —
// `before` just records what the raw stats looked like, for reporting.
// Body: { fileName, columns, data, dtypes?, targetColumn?, before?, cleaningStatus?, cleaningDetails? }
router.post('/', requireAuth, async (req, res) => {
  try {
    const { fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails, preScaleData, preScaleColumns } = req.body;

    if (!fileName || !Array.isArray(columns) || !Array.isArray(data)) {
      return res.status(400).json({ message: 'fileName, columns, and data are required.' });
    }
    if (cleaningStatus && cleaningStatus.ready !== 'done') {
      return res.status(400).json({ message: 'Dataset must finish the cleaning pipeline before it can be saved.' });
    }

    const user = await User.findById(req.userId);

    const dataset = await Dataset.create({
      owner: req.userId,
      teamId: user?.teamId || null,
      fileName,
      columns,
      dtypes: dtypes || {},
      data,
      preScaleData: preScaleData || data,
      preScaleColumns: preScaleColumns || columns,
      targetColumn: targetColumn || null,
      before: before || { missing: 0, duplicates: 0 },
      cleaningStatus: cleaningStatus || {},
      cleaningDetails: cleaningDetails || {},
      // Solo accounts skip certification entirely; team accounts start as draft
      // and move through the certification queue (see certification workflow, next step).
      certification: { status: user?.accountType === 'solo' ? 'certified' : 'draft', rejectionReason: null, submittedAt: null },
    });

    res.status(201).json({ dataset: dataset.toFull() });
  } catch (err) {
    console.error('Create dataset error:', err.message);
    res.status(500).json({ message: 'Could not save dataset.' });
  }
});

// GET /api/datasets — list current user's own datasets (summary only, no row data)
router.get('/', requireAuth, async (req, res) => {
  try {
    const datasets = await Dataset.find({ owner: req.userId }).sort({ createdAt: -1 });
    res.json({ datasets: datasets.map((d) => d.toSummary()) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load datasets.' });
  }
});

// GET /api/datasets/:id — full record, used to resume work on a dataset
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });

    const isOwner = String(dataset.owner) === String(req.userId);
    if (!isOwner) {
      const requester = await User.findById(req.userId);
      if (requester?.role !== 'admin') {
        return res.status(403).json({ message: 'You do not have access to this dataset.' });
      }
    }

    res.json({ dataset: dataset.toFull() });
  } catch (err) {
    res.status(500).json({ message: 'Could not load dataset.' });
  }
});

// PUT /api/datasets/:id — update cleaning progress, target column, or trained models.
// Only the owner can edit their own working dataset.
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You do not have access to this dataset.' });
    }

    const editable = [
      'data', 'columns', 'dtypes', 'targetColumn',
      'preScaleData', 'preScaleColumns',
      'cleaningStatus', 'cleaningDetails',
      'trainedModels', 'bestModel', 'featureCols', 'classes', 'trainedOnRows',
    ];
    for (const key of editable) {
      if (req.body[key] !== undefined) dataset[key] = req.body[key];
    }

    await dataset.save();
    res.json({ dataset: dataset.toFull() });
  } catch (err) {
    console.error('Update dataset error:', err.message);
    res.status(500).json({ message: 'Could not update dataset.' });
  }
});

// PUT /api/datasets/:id/certification — submit for certification (team accounts)
router.put('/:id/certification', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You do not have access to this dataset.' });
    }

    dataset.certification = { status: 'pending', rejectionReason: null, submittedAt: new Date() };
    await dataset.save();
    res.json({ dataset: dataset.toFull() });
  } catch (err) {
    res.status(500).json({ message: 'Could not submit dataset for certification.' });
  }
});

// DELETE /api/datasets/:id — owner only
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You do not have access to this dataset.' });
    }

    // Remove everything that hangs off this dataset first, so nothing is left
    // pointing at a dataset that no longer exists (a saved dashboard would be
    // unreachable, and an analysis request would show as "Unknown dataset" in
    // the admin queue).
    await Report.deleteMany({ dataset: dataset._id });
    await AnalysisRequest.deleteMany({ dataset: dataset._id });
    await dataset.deleteOne();
    res.json({ message: 'Dataset deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete dataset.' });
  }
});

export default router;
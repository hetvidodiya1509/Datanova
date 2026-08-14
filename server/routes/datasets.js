import express from 'express';
import Dataset from '../models/Dataset.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// POST /api/datasets — save a dataset AFTER it's been through the cleaning
// pipeline. We only persist the cleaned `data`, never the raw upload —
// `before` just records what the raw stats looked like, for reporting.
// Body: { fileName, columns, data, dtypes?, targetColumn?, before?, cleaningStatus?, cleaningDetails? }
router.post('/', requireAuth, async (req, res) => {
  try {
    const { fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails } = req.body;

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

    await dataset.deleteOne();
    res.json({ message: 'Dataset deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete dataset.' });
  }
});

export default router;

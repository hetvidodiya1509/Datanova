import express from 'express';
import Report from '../models/Report.js';
import Dataset from '../models/Dataset.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// POST /api/reports — save a generated dashboard for a dataset.
// One report per (dataset, owner) — re-saving overwrites the previous one
// rather than piling up duplicates, since a dashboard is a derived view of
// the dataset's current data, not a versioned history.
router.post('/', requireAuth, async (req, res) => {
  try {
    const { datasetId, layoutTemplate, targetColumn, kpis, charts, insights } = req.body;
    if (!datasetId) return res.status(400).json({ message: 'datasetId is required.' });

    const dataset = await Dataset.findById(datasetId);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You can only build a dashboard for your own dataset.' });
    }

    const user = await User.findById(req.userId);

    const report = await Report.findOneAndUpdate(
      { dataset: datasetId, owner: req.userId },
      {
        dataset: datasetId,
        owner: req.userId,
        teamId: user?.teamId || null,
        layoutTemplate: layoutTemplate || 'classic',
        targetColumn: targetColumn || null,
        kpis: kpis || [],
        charts: charts || [],
        insights: insights || [],
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(201).json({ report: report.toFull() });
  } catch (err) {
    console.error('Save report error:', err.message);
    res.status(500).json({ message: 'Could not save dashboard.' });
  }
});

// GET /api/reports — list current user's saved dashboards (summary, for a picker/list view)
router.get('/', requireAuth, async (req, res) => {
  try {
    const reports = await Report.find({ owner: req.userId }).sort({ updatedAt: -1 }).populate('dataset', 'fileName');
    res.json({
      reports: reports.map((r) => ({
        id: r._id,
        datasetId: r.dataset?._id,
        fileName: r.dataset?.fileName || 'Unknown dataset',
        layoutTemplate: r.layoutTemplate,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not load your dashboards.' });
  }
});

// GET /api/reports/dataset/:datasetId — fetch the saved dashboard for one dataset.
// Owner can always view; an admin can view too (e.g. reviewing a team member's work).
router.get('/dataset/:datasetId', requireAuth, async (req, res) => {
  try {
    const report = await Report.findOne({ dataset: req.params.datasetId });
    if (!report) return res.status(404).json({ message: 'No saved dashboard for this dataset yet.' });

    const isOwner = String(report.owner) === String(req.userId);
    if (!isOwner) {
      const requester = await User.findById(req.userId);
      if (requester?.role !== 'admin') {
        return res.status(403).json({ message: 'You do not have access to this dashboard.' });
      }
    }

    res.json({ report: report.toFull() });
  } catch (err) {
    res.status(500).json({ message: 'Could not load dashboard.' });
  }
});

// PUT /api/reports/:id — switch layout template without recomputing everything
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Dashboard not found.' });
    if (String(report.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You do not have access to this dashboard.' });
    }

    const { layoutTemplate } = req.body;
    if (layoutTemplate) report.layoutTemplate = layoutTemplate;
    await report.save();

    res.json({ report: report.toFull() });
  } catch (err) {
    res.status(500).json({ message: 'Could not update dashboard.' });
  }
});

// DELETE /api/reports/:id — owner only
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Dashboard not found.' });
    if (String(report.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You do not have access to this dashboard.' });
    }

    await report.deleteOne();
    res.json({ message: 'Dashboard deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete dashboard.' });
  }
});

export default router;

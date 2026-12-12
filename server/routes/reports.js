import express from 'express';
import Report from '../models/Report.js';
import Dataset from '../models/Dataset.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function formatReportSummary(r, requesterId) {
  const ownerId = r.owner?._id || r.owner || null;
  const teamObj = r.teamId && typeof r.teamId === 'object' ? r.teamId : null;
  const dsObj = r.dataset && typeof r.dataset === 'object' ? r.dataset : null;
  return {
    id: r._id,
    type: r.type || 'dashboard',
    title: r.title || dsObj?.fileName || r.datasetName || 'Report',
    datasetId: dsObj?._id || r.dataset || null,
    fileName: dsObj?.fileName || r.datasetName || 'Unknown dataset',
    datasetName: dsObj?.fileName || r.datasetName || 'Unknown dataset',
    ownerId,
    ownerName: r.owner?.name || 'Unknown',
    teamId: teamObj?._id || r.teamId || null,
    teamName: teamObj?.name || '—',
    isOwner: String(ownerId) === String(requesterId),
    layoutTemplate: r.layoutTemplate || 'classic',
    targetColumn: r.targetColumn || null,
    modelName: r.modelName || null,
    mainResult: r.mainResult || null,
    chartCount: Array.isArray(r.charts) ? r.charts.length : 0,
    approvalStatus: r.approvalStatus || 'draft',
    reviewNote: r.reviewNote || null,
    reviewedByName: r.reviewedBy?.name || null,
    reviewedAt: r.reviewedAt || null,
    submittedAt: r.submittedAt || null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function canReadReport(report, user) {
  const ownerId = report.owner?._id || report.owner;
  if (String(ownerId) === String(user._id)) return true;
  if (user.role === 'admin') return true;
  const reportTeamId = report.teamId?._id || report.teamId;
  return Boolean(user.teamId && reportTeamId && String(reportTeamId) === String(user.teamId));
}

// POST /api/reports — analyst saves a dashboard OR a PDF report record.
router.post('/', requireAuth, async (req, res) => {
  try {
    if (req.user?.role === 'admin') {
      return res.status(403).json({ message: 'Admins have read-only access to reports.' });
    }

    const {
      datasetId, type = 'dashboard', title, layoutTemplate, targetColumn,
      modelName, mainResult, metrics, narrative, cleaningSummary,
      kpis, charts, insights, approvalStatus,
    } = req.body;

    if (!datasetId) return res.status(400).json({ message: 'datasetId is required.' });
    if (!['pdf', 'dashboard'].includes(type)) {
      return res.status(400).json({ message: 'type must be "pdf" or "dashboard".' });
    }

    const dataset = await Dataset.findById(datasetId);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You can only save reports for your own dataset.' });
    }

    const user = req.user || await User.findById(req.userId);
    const resolvedTeamId = user?.teamId || dataset.teamId || null;
    const isSoloUser = user?.accountType === 'solo';
    const nextApprovalStatus = isSoloUser
      ? 'approved'
      : (['pending', 'draft'].includes(approvalStatus) ? approvalStatus : 'pending');
    const submittedAt = nextApprovalStatus === 'pending' ? new Date() : null;

    if (type === 'pdf') {
      const report = await Report.create({
        type: 'pdf',
        title: title || `${dataset.fileName} — Report`,
        dataset: dataset._id,
        datasetName: dataset.fileName,
        owner: req.userId,
        teamId: resolvedTeamId,
        layoutTemplate: layoutTemplate || 'classic',
        targetColumn: targetColumn || dataset.targetColumn || null,
        modelName: modelName || null,
        mainResult: mainResult || null,
        metrics: metrics || null,
        narrative: narrative || [],
        cleaningSummary: cleaningSummary || null,
        kpis: kpis || [],
        charts: charts || [],
        insights: insights || [],
        approvalStatus: nextApprovalStatus,
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        submittedAt,
      });
      await report.populate('owner', 'name');
      await report.populate('teamId', 'name');
      await report.populate('dataset', 'fileName');
      await report.populate('reviewedBy', 'name');
      return res.status(201).json({ report: { ...report.toFull(), ...formatReportSummary(report, req.userId) } });
    }

    // Dashboard: one saved dashboard per (dataset, owner, type: 'dashboard')
    const report = await Report.findOneAndUpdate(
      { dataset: datasetId, owner: req.userId, type: 'dashboard' },
      {
        type: 'dashboard',
        title: title || `${dataset.fileName} — Visual Dashboard`,
        dataset: datasetId,
        datasetName: dataset.fileName,
        owner: req.userId,
        teamId: resolvedTeamId,
        layoutTemplate: layoutTemplate || 'classic',
        targetColumn: targetColumn || dataset.targetColumn || null,
        kpis: kpis || [],
        charts: charts || [],
        insights: insights || [],
        approvalStatus: nextApprovalStatus,
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        submittedAt,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    await report.populate('owner', 'name');
    await report.populate('teamId', 'name');
    await report.populate('dataset', 'fileName');
    await report.populate('reviewedBy', 'name');
    res.status(201).json({ report: { ...report.toFull(), ...formatReportSummary(report, req.userId) } });
  } catch (err) {
    console.error('Save report error:', err.message);
    res.status(500).json({ message: 'Could not save report.' });
  }
});

// GET /api/reports — Admin: all reports; Analyst: own and own-team reports only.
// Optional query ?type=pdf | dashboard
router.get('/', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user?.role === 'admin';
    let filter = { owner: req.userId };
    if (isAdmin) {
      filter = {};
    } else if (req.user?.teamId) {
      filter = { $or: [{ owner: req.userId }, { teamId: req.user.teamId }] };
    }

    if (req.query.type === 'pdf') {
      filter.type = 'pdf';
    } else if (req.query.type === 'dashboard') {
      // Legacy reports created before `type` existed default to dashboard
      filter = {
        ...filter,
        $and: [{ $or: [{ type: 'dashboard' }, { type: { $exists: false } }] }],
      };
    }

    const reports = await Report.find(filter)
      .sort({ updatedAt: -1 })
      .populate('dataset', 'fileName')
      .populate('owner', 'name')
      .populate('teamId', 'name')
      .populate('reviewedBy', 'name');

    res.json({ reports: reports.map((r) => formatReportSummary(r, req.userId)) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load reports.' });
  }
});

// GET /api/reports/dataset/:datasetId — fetch the saved dashboard for one dataset.
router.get('/dataset/:datasetId', requireAuth, async (req, res) => {
  try {
    const report = await Report.findOne({
      dataset: req.params.datasetId,
      $or: [{ type: 'dashboard' }, { type: { $exists: false } }],
    })
      .populate('dataset', 'fileName')
      .populate('owner', 'name')
      .populate('teamId', 'name');

    if (!report) return res.status(404).json({ message: 'No saved dashboard for this dataset yet.' });
    if (!canReadReport(report, req.user)) {
      return res.status(404).json({ message: 'Report not found.' });
    }

    res.json({ report: { ...report.toFull(), ...formatReportSummary(report, req.userId) } });
  } catch (err) {
    res.status(500).json({ message: 'Could not load dashboard.' });
  }
});

// GET /api/reports/:id — full report detail (PDF metadata or Visual Dashboard)
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id)
      .populate('dataset', 'fileName')
      .populate('owner', 'name')
      .populate('teamId', 'name')
      .populate('reviewedBy', 'name');

    if (!report) return res.status(404).json({ message: 'Report not found.' });
    if (!canReadReport(report, req.user)) {
      return res.status(404).json({ message: 'Report not found.' });
    }

    res.json({ report: { ...report.toFull(), ...formatReportSummary(report, req.userId) } });
  } catch (err) {
    res.status(500).json({ message: 'Could not load report.' });
  }
});

// PUT /api/reports/:id — owner only (update dashboard layout/config)
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found.' });
    if (!canReadReport(report, req.user)) {
      return res.status(404).json({ message: 'Report not found.' });
    }
    if (String(report.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'Only the owner can edit this report.' });
    }

    const { layoutTemplate, title, kpis, charts, insights } = req.body;
    if (layoutTemplate !== undefined) report.layoutTemplate = layoutTemplate;
    if (title !== undefined) report.title = title;
    if (kpis !== undefined) report.kpis = kpis;
    if (charts !== undefined) report.charts = charts;
    if (insights !== undefined) report.insights = insights;
    await report.save();

    await report.populate('dataset', 'fileName');
    await report.populate('owner', 'name');
    await report.populate('teamId', 'name');
    res.json({ report: { ...report.toFull(), ...formatReportSummary(report, req.userId) } });
  } catch (err) {
    res.status(500).json({ message: 'Could not update report.' });
  }
});

// DELETE /api/reports/:id — owner or admin
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found.' });
    if (!canReadReport(report, req.user)) {
      return res.status(404).json({ message: 'Report not found.' });
    }

    const isOwner = String(report.owner) === String(req.userId);
    const isAdmin = req.user?.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Only the owner or an admin can delete this report.' });
    }

    await report.deleteOne();
    res.json({ message: 'Report deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete report.' });
  }
});

export default router;

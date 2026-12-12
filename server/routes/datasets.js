import express from 'express';
import Dataset from '../models/Dataset.js';
import User from '../models/User.js';
import Report from '../models/Report.js';
import AnalysisRequest from '../models/AnalysisRequest.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { notifyAdmins, notifyTeamAndOwner } from '../lib/notify.js';

const router = express.Router();

function cleaningStepsFromStatus(statusObj) {
  if (!statusObj || typeof statusObj !== 'object') return [];
  return Object.entries(statusObj)
    .filter(([, v]) => v === 'done')
    .map(([k]) => k);
}

function mapQueueItem(d) {
  const rows = Array.isArray(d.data) ? d.data.length : 0;
  const cols = Array.isArray(d.columns) ? d.columns.length : 0;
  const missing = d.before?.missing || 0;
  const totalCells = rows * Math.max(1, cols);
  const missingPct = totalCells > 0 ? Number(((missing / totalCells) * 100).toFixed(1)) : 0;
  const cert = d.certification || {};

  return {
    id: d._id,
    name: d.fileName,
    owner: d.owner?.name || 'Unknown',
    ownerId: d.owner?._id || d.owner || null,
    team: d.teamId?.name || '—',
    teamId: d.teamId?._id || d.teamId || null,
    rows,
    cols,
    missing,
    missingPct,
    duplicates: d.before?.duplicates || 0,
    targetColumn: d.targetColumn || null,
    cleaningSteps: cleaningStepsFromStatus(d.cleaningStatus),
    status: cert.status || 'draft',
    reviewNote: cert.reviewNote || cert.rejectionReason || null,
    rejectionReason: cert.rejectionReason || null,
    reviewedBy: cert.reviewedBy?.name || null,
    reviewedAt: cert.reviewedAt || null,
    submittedAt: cert.submittedAt || null,
  };
}

// GET /api/datasets/certification/queue — admin only.
router.get('/certification/queue', requireAuth, requireAdmin, async (req, res) => {
  try {
    const datasets = await Dataset.find({ 'certification.status': { $in: ['pending', 'certified', 'rejected'] } })
      .sort({ 'certification.submittedAt': -1, updatedAt: -1 })
      .populate('owner', 'name email')
      .populate('teamId', 'name')
      .populate('certification.reviewedBy', 'name');

    res.json({ queue: datasets.map(mapQueueItem) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load certification queue.' });
  }
});

// PUT /api/datasets/:id/certification/decision — admin only. Approve or reject with note.
router.put('/:id/certification/decision', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status, note, reason } = req.body;
    if (!['certified', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'status must be "certified" or "rejected".' });
    }
    const cleanNote = (note !== undefined ? note : reason) ? String(note !== undefined ? note : reason).trim() : '';
    if (status === 'rejected' && !cleanNote) {
      return res.status(400).json({ message: 'A rejection note is required.' });
    }

    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });

    dataset.certification = {
      status,
      reviewNote: cleanNote || null,
      rejectionReason: status === 'rejected' ? cleanNote : null,
      reviewedBy: req.userId,
      reviewedAt: new Date(),
      submittedAt: dataset.certification?.submittedAt || new Date(),
    };
    await dataset.save();

    await dataset.populate('owner', 'name');
    await dataset.populate('teamId', 'name');
    await dataset.populate('certification.reviewedBy', 'name');

    const reviewerName = dataset.certification?.reviewedBy?.name || req.user?.name || 'Admin';
    await notifyTeamAndOwner({
      ownerId: dataset.owner?._id || dataset.owner,
      teamId: dataset.teamId?._id || dataset.teamId,
      excludeUserId: req.userId,
      title: status === 'certified' ? 'Dataset Certified' : 'Dataset Certification Rejected',
      message: status === 'certified'
        ? `${reviewerName} certified "${dataset.fileName}" — ready for modeling.${cleanNote ? ` Note: "${cleanNote}"` : ''}`
        : `${reviewerName} rejected "${dataset.fileName}": "${cleanNote}"`,
      tone: status === 'certified' ? 'ok' : 'danger',
      category: 'certification',
      targetPage: 'datasets',
      refId: String(dataset._id),
    });

    res.json({ dataset: dataset.toFull(), queueItem: mapQueueItem(dataset) });
  } catch (err) {
    res.status(500).json({ message: 'Could not record certification decision.' });
  }
});

// POST /api/datasets — analyst saves a cleaned dataset with owner + team.
router.post('/', requireAuth, async (req, res) => {
  try {
    if (req.user?.role === 'admin') {
      return res.status(403).json({ message: 'Admins cannot upload or create analyst datasets.' });
    }
    const { fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails, preScaleData, preScaleColumns } = req.body;

    if (!fileName || !Array.isArray(columns) || !Array.isArray(data)) {
      return res.status(400).json({ message: 'fileName, columns, and data are required.' });
    }
    if (cleaningStatus && cleaningStatus.ready !== 'done') {
      return res.status(400).json({ message: 'Dataset must finish the cleaning pipeline before it can be saved.' });
    }

    const user = req.user || await User.findById(req.userId);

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
      certification: {
        status: user?.accountType === 'solo' ? 'certified' : 'draft',
        rejectionReason: null,
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        submittedAt: null,
      },
    });

    res.status(201).json({ dataset: dataset.toFull() });
  } catch (err) {
    console.error('Create dataset error:', err.message);
    res.status(500).json({ message: 'Could not save dataset.' });
  }
});

// GET /api/datasets — Admin: all datasets; Analyst: own and own-team datasets only.
router.get('/', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user?.role === 'admin';
    let filter = { owner: req.userId };
    if (isAdmin) {
      filter = {};
    } else if (req.user?.teamId) {
      filter = { $or: [{ owner: req.userId }, { teamId: req.user.teamId }] };
    }

    const datasets = await Dataset.find(filter)
      .sort({ createdAt: -1 })
      .populate('owner', 'name')
      .populate('teamId', 'name')
      .populate('certification.reviewedBy', 'name');

    res.json({
      datasets: datasets.map((d) => {
        const s = d.toSummary();
        const ownerId = d.owner?._id || d.owner;
        const isOwner = String(ownerId) === String(req.userId);
        return {
          ...s,
          ownerId,
          ownerName: d.owner?.name || 'Unknown',
          teamName: d.teamId?.name || '—',
          isOwner,
          certification: {
            ...(s.certification || {}),
            reviewedByName: d.certification?.reviewedBy?.name || null,
          },
        };
      }),
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not load datasets.' });
  }
});

// GET /api/datasets/:id — full record (Owner, same-team teammate read-only, or Admin; other team -> 404)
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id)
      .populate('owner', 'name')
      .populate('teamId', 'name')
      .populate('certification.reviewedBy', 'name');

    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });

    const ownerId = dataset.owner?._id || dataset.owner;
    const isOwner = String(ownerId) === String(req.userId);
    const isAdmin = req.user?.role === 'admin';
    const sameTeam = req.user?.teamId && dataset.teamId && String(dataset.teamId._id || dataset.teamId) === String(req.user.teamId);

    if (!isOwner && !isAdmin && !sameTeam) {
      return res.status(404).json({ message: 'Dataset not found.' });
    }

    const full = dataset.toFull();
    res.json({
      dataset: {
        ...full,
        ownerId,
        ownerName: dataset.owner?.name || 'Unknown',
        teamName: dataset.teamId?.name || '—',
        isOwner,
        certification: {
          ...(full.certification || {}),
          reviewedByName: dataset.certification?.reviewedBy?.name || null,
        },
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not load dataset.' });
  }
});

// PUT /api/datasets/:id — owner only; blocked while certification is pending.
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });

    const isOwner = String(dataset.owner) === String(req.userId);
    const sameTeam = req.user?.teamId && dataset.teamId && String(dataset.teamId) === String(req.user.teamId);
    if (!isOwner) {
      if (!sameTeam && req.user?.role !== 'admin') {
        return res.status(404).json({ message: 'Dataset not found.' });
      }
      return res.status(403).json({ message: 'Only the dataset owner can edit this dataset.' });
    }

    if (dataset.certification?.status === 'pending') {
      return res.status(400).json({ message: 'A dataset with pending certification cannot be edited until reviewed.' });
    }

    const editable = [
      'data', 'columns', 'dtypes', 'targetColumn',
      'preScaleData', 'preScaleColumns', 'before',
      'cleaningStatus', 'cleaningDetails',
      'trainedModels', 'bestModel', 'featureCols', 'classes', 'trainedOnRows',
    ];
    for (const key of editable) {
      if (req.body[key] !== undefined) dataset[key] = req.body[key];
    }

    await dataset.save();
    await dataset.populate('owner', 'name');
    await dataset.populate('teamId', 'name');

    const actorName = dataset.owner?.name || req.user?.name || 'Team Analyst';
    const teamLabel = dataset.teamId?.name || 'Team';
    await notifyAdmins({
      title: 'Dataset Certification Request',
      message: `${actorName} (${teamLabel}) submitted "${dataset.fileName}" for certification.`,
      tone: 'info',
      category: 'certification',
      targetPage: 'certification',
      refId: String(dataset._id),
      upsertUnreadByRef: true,
    });

    res.json({ dataset: dataset.toFull() });
  } catch (err) {
    console.error('Update dataset error:', err.message);
    res.status(500).json({ message: 'Could not update dataset.' });
  }
});

// PUT /api/datasets/:id/certification — owner submits Draft or Rejected dataset for certification.
router.put('/:id/certification', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'Only the dataset owner can submit it for certification.' });
    }

    const currentStatus = dataset.certification?.status || 'draft';
    if (currentStatus === 'pending') {
      return res.status(400).json({ message: 'This dataset is already pending certification.' });
    }
    if (currentStatus === 'certified') {
      return res.status(400).json({ message: 'This dataset is already certified.' });
    }

    dataset.certification = {
      status: 'pending',
      rejectionReason: null,
      reviewNote: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: new Date(),
    };
    await dataset.save();
    await dataset.populate('owner', 'name');
    await dataset.populate('teamId', 'name');

    const actorName = dataset.owner?.name || req.user?.name || 'Team Analyst';
    const teamLabel = dataset.teamId?.name || 'Team';
    await notifyAdmins({
      title: 'Dataset Certification Request',
      message: `${actorName} (${teamLabel}) submitted "${dataset.fileName}" for certification.`,
      tone: 'info',
      category: 'certification',
      targetPage: 'certification',
      refId: String(dataset._id),
      upsertUnreadByRef: true,
    });

    res.json({ dataset: dataset.toFull() });
  } catch (err) {
    res.status(500).json({ message: 'Could not submit dataset for certification.' });
  }
});

// DELETE /api/datasets/:id — owner (when not pending) or admin
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const dataset = await Dataset.findById(req.params.id);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });

    const isOwner = String(dataset.owner) === String(req.userId);
    const isAdmin = req.user?.role === 'admin';
    const sameTeam = req.user?.teamId && dataset.teamId && String(dataset.teamId) === String(req.user.teamId);

    if (!isOwner && !isAdmin) {
      if (!sameTeam) return res.status(404).json({ message: 'Dataset not found.' });
      return res.status(403).json({ message: 'Only the dataset owner or an admin can delete this dataset.' });
    }

    if (!isAdmin && dataset.certification?.status === 'pending') {
      return res.status(400).json({ message: 'A dataset with pending certification cannot be deleted until reviewed.' });
    }

    await Report.deleteMany({ dataset: dataset._id });
    await AnalysisRequest.deleteMany({ dataset: dataset._id });
    await dataset.deleteOne();
    res.json({ message: 'Dataset deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete dataset.' });
  }
});

export default router;

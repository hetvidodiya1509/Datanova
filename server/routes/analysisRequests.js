import express from 'express';
import AnalysisRequest from '../models/AnalysisRequest.js';
import Dataset from '../models/Dataset.js';
import Report from '../models/Report.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { notifyAdmins, notifyTeamAndOwner } from '../lib/notify.js';

const router = express.Router();

function mapRequest(r) {
  const pdfObj = r.pdfReport && typeof r.pdfReport === 'object' ? r.pdfReport : null;
  const visObj = r.visualReport && typeof r.visualReport === 'object' ? r.visualReport : null;

  return {
    id: r._id,
    datasetId: r.dataset?._id || r.dataset || null,
    name: r.dataset?.fileName || 'Unknown dataset',
    datasetName: r.dataset?.fileName || 'Unknown dataset',
    owner: r.owner?.name || 'Unknown',
    ownerId: r.owner?._id || r.owner || null,
    team: r.teamId?.name || '—',
    teamId: r.teamId?._id || r.teamId || null,
    templateId: r.templateId || null,
    templateName: r.templateName || null,
    targetColumn: r.targetColumn || r.dataset?.targetColumn || null,
    requestedModel: r.modelName || r.requestedModel || null,
    modelName: r.modelName || r.requestedModel || null,
    mainResult: r.mainResult || null,
    metrics: r.metrics || null,
    trainedOnRows: r.trainedOnRows || 0,
    purposeNote: r.purposeNote || '',
    pdfReportId: pdfObj?._id || r.pdfReport || null,
    pdfReport: pdfObj ? {
      id: pdfObj._id,
      title: pdfObj.title || `${r.dataset?.fileName || 'Dataset'} — Report`,
      modelName: pdfObj.modelName || r.modelName || null,
      mainResult: pdfObj.mainResult || r.mainResult || null,
      approvalStatus: pdfObj.approvalStatus || r.status || 'pending',
    } : null,
    visualReportId: visObj?._id || r.visualReport || null,
    visualReport: visObj ? {
      id: visObj._id,
      title: visObj.title || `${r.dataset?.fileName || 'Dataset'} — Visual Dashboard`,
      chartCount: Array.isArray(visObj.charts) ? visObj.charts.length : 0,
      targetColumn: visObj.targetColumn || r.targetColumn || null,
      approvalStatus: visObj.approvalStatus || r.status || 'pending',
    } : null,
    priority: r.priority || 'Medium',
    reviewNotes: r.reviewNotes || '',
    status: r.status || 'pending',
    rejectionReason: r.rejectionReason || null,
    reviewedBy: r.reviewedBy?.name || null,
    reviewedByName: r.reviewedBy?.name || null,
    reviewedAt: r.reviewedAt || null,
    submittedAt: r.submittedAt || r.createdAt,
    completedAt: r.completedAt || r.createdAt,
    createdAt: r.createdAt,
  };
}

function populateApproval(query) {
  return query
    .populate('owner', 'name')
    .populate('teamId', 'name')
    .populate('dataset', 'fileName targetColumn')
    .populate('reviewedBy', 'name')
    .populate('pdfReport', 'title modelName mainResult approvalStatus')
    .populate('visualReport', 'title targetColumn charts approvalStatus');
}

// POST /api/analysis-requests — analyst submits completed analysis + PDF report + visual report for admin approval.
router.post('/', requireAuth, async (req, res) => {
  try {
    if (req.user?.role === 'admin') {
      return res.status(403).json({ message: 'Admins review analysis approvals rather than submitting them.' });
    }
    const {
      datasetId, templateId, templateName, targetColumn,
      requestedModel, modelName, mainResult, metrics, trainedOnRows,
      purposeNote, pdfReportId, visualReportId,
    } = req.body;
    if (!datasetId) return res.status(400).json({ message: 'datasetId is required.' });

    const dataset = await Dataset.findById(datasetId);
    if (!dataset) return res.status(404).json({ message: 'Dataset not found.' });
    if (String(dataset.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'You can only submit your own analysis results for approval.' });
    }
    if (dataset.certification?.status !== 'certified') {
      return res.status(400).json({ message: 'This dataset must be certified by an admin first.' });
    }

    const user = req.user || await User.findById(req.userId);
    const resolvedTeamId = user?.teamId || dataset.teamId || null;

    // Resolve latest saved PDF report & Visual Dashboard for this dataset if IDs weren't passed explicitly
    let resolvedPdfId = pdfReportId || null;
    let resolvedVisualId = visualReportId || null;

    if (!resolvedPdfId) {
      const latestPdf = await Report.findOne({ dataset: dataset._id, owner: req.userId, type: 'pdf' }).sort({ createdAt: -1 });
      if (latestPdf) resolvedPdfId = latestPdf._id;
    }
    if (!resolvedVisualId) {
      const latestVisual = await Report.findOne({
        dataset: dataset._id,
        owner: req.userId,
        $or: [{ type: 'dashboard' }, { type: { $exists: false } }],
      }).sort({ updatedAt: -1 });
      if (latestVisual) resolvedVisualId = latestVisual._id;
    }

    const now = new Date();
    const resolvedModel = modelName || requestedModel || dataset.bestModel?.name || null;
    const resolvedResult = mainResult
      || (dataset.bestModel?.metrics?.accuracy !== undefined
        ? `${(dataset.bestModel.metrics.accuracy * 100).toFixed(1)}% accuracy`
        : null);

    // Reuse existing approval item for (dataset, owner) or create one
    const approval = await AnalysisRequest.findOneAndUpdate(
      { dataset: dataset._id, owner: req.userId },
      {
        dataset: dataset._id,
        owner: req.userId,
        teamId: resolvedTeamId,
        templateId: templateId || null,
        templateName: templateName || null,
        targetColumn: targetColumn || dataset.targetColumn || null,
        requestedModel: resolvedModel,
        modelName: resolvedModel,
        mainResult: resolvedResult,
        metrics: metrics || dataset.bestModel?.metrics || null,
        trainedOnRows: trainedOnRows || dataset.trainedOnRows || 0,
        purposeNote: purposeNote ? String(purposeNote).trim() : '',
        pdfReport: resolvedPdfId,
        visualReport: resolvedVisualId,
        status: 'pending',
        rejectionReason: null,
        reviewNotes: '',
        reviewedBy: null,
        reviewedAt: null,
        submittedAt: now,
        completedAt: now,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Sync linked reports to 'pending' approval status
    const reportIds = [resolvedPdfId, resolvedVisualId].filter(Boolean);
    if (reportIds.length > 0) {
      await Report.updateMany(
        { _id: { $in: reportIds }, owner: req.userId },
        { approvalStatus: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null, submittedAt: now }
      );
    }

    const populated = await populateApproval(AnalysisRequest.findById(approval._id));
    const ownerName = populated.owner?.name || req.user?.name || 'Team Analyst';
    const teamLabel = populated.teamId?.name || 'Team';
    const attachedLabel = [resolvedPdfId ? 'Report' : null, resolvedVisualId ? 'Visual Report' : null].filter(Boolean).join(' & ');

    await notifyAdmins({
      title: 'Analysis Approval Request',
      message: `${ownerName} (${teamLabel}) submitted "${dataset.fileName}"${resolvedModel ? ` (${resolvedModel})` : ''}${attachedLabel ? ` with ${attachedLabel}` : ''} for approval.`,
      tone: 'info',
      category: 'approval',
      targetPage: 'requests',
      refId: String(approval._id),
      upsertUnreadByRef: true,
    });

    res.status(201).json({ request: mapRequest(populated) });
  } catch (err) {
    console.error('Submit analysis approval error:', err.message);
    res.status(500).json({ message: 'Could not submit analysis for admin approval.' });
  }
});

// GET /api/analysis-requests/mine — current analyst's submitted approvals
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const requests = await populateApproval(
      AnalysisRequest.find({ owner: req.userId }).sort({ submittedAt: -1, createdAt: -1 })
    );
    res.json({ requests: requests.map(mapRequest) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load your analysis approval status.' });
  }
});

// GET /api/analysis-requests — admin only, full approval queue across all teams
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const requests = await populateApproval(
      AnalysisRequest.find().sort({ submittedAt: -1, createdAt: -1 })
    );
    res.json({ requests: requests.map(mapRequest) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load analysis approval queue.' });
  }
});

// PUT /api/analysis-requests/:id/decision — admin only. Approve or reject completed analysis + reports.
router.put('/:id/decision', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status, note, reason } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'status must be "approved" or "rejected".' });
    }
    const cleanNote = (note !== undefined ? note : reason) ? String(note !== undefined ? note : reason).trim() : '';
    if (status === 'rejected' && !cleanNote) {
      return res.status(400).json({ message: 'A rejection reason is required.' });
    }

    const approval = await AnalysisRequest.findById(req.params.id);
    if (!approval) return res.status(404).json({ message: 'Analysis approval item not found.' });

    const now = new Date();
    approval.status = status;
    if (cleanNote) approval.reviewNotes = cleanNote;
    approval.rejectionReason = status === 'rejected' ? cleanNote : null;
    approval.reviewedBy = req.userId;
    approval.reviewedAt = now;
    await approval.save();

    // Update linked PDF report & visual report approval status
    const reportIds = [approval.pdfReport, approval.visualReport].filter(Boolean);
    if (reportIds.length > 0) {
      await Report.updateMany(
        { _id: { $in: reportIds } },
        {
          approvalStatus: status,
          reviewNote: cleanNote || null,
          reviewedBy: req.userId,
          reviewedAt: now,
        }
      );
    } else {
      await Report.updateMany(
        { dataset: approval.dataset, owner: approval.owner },
        {
          approvalStatus: status,
          reviewNote: cleanNote || null,
          reviewedBy: req.userId,
          reviewedAt: now,
        }
      );
    }

    const populated = await populateApproval(AnalysisRequest.findById(approval._id));
    const reviewerName = populated.reviewedBy?.name || req.user?.name || 'Admin';
    const dsName = populated.dataset?.fileName || 'Dataset';

    await notifyTeamAndOwner({
      ownerId: approval.owner,
      teamId: approval.teamId,
      excludeUserId: req.userId,
      title: status === 'approved' ? 'Analysis & Reports Approved' : 'Analysis Approval Rejected',
      message: status === 'approved'
        ? `${reviewerName} approved "${dsName}" analysis, Report & Visual Report.${cleanNote ? ` Note: "${cleanNote}"` : ''}`
        : `${reviewerName} rejected "${dsName}" analysis: "${cleanNote}"`,
      tone: status === 'approved' ? 'ok' : 'danger',
      category: 'approval',
      targetPage: status === 'approved' ? 'reports' : 'analyses',
      refId: String(approval._id),
    });

    res.json({ request: mapRequest(populated) });
  } catch (err) {
    res.status(500).json({ message: 'Could not record approval decision.' });
  }
});

// PUT /api/analysis-requests/:id/complete — kept for compatibility
router.put('/:id/complete', requireAuth, async (req, res) => {
  try {
    const approval = await AnalysisRequest.findById(req.params.id);
    if (!approval) return res.status(404).json({ message: 'Approval item not found.' });
    if (String(approval.owner) !== String(req.userId)) {
      return res.status(403).json({ message: 'Only the owner can update this item.' });
    }
    approval.completedAt = new Date();
    await approval.save();
    const populated = await populateApproval(AnalysisRequest.findById(approval._id));
    const reviewerName = populated.reviewedBy?.name || req.user?.name || 'Admin';
    const dsName = populated.dataset?.fileName || 'Dataset';

    await notifyTeamAndOwner({
      ownerId: approval.owner,
      teamId: approval.teamId,
      excludeUserId: req.userId,
      title: status === 'approved' ? 'Analysis & Reports Approved' : 'Analysis Approval Rejected',
      message: status === 'approved'
        ? `${reviewerName} approved "${dsName}" analysis, Report & Visual Report.${cleanNote ? ` Note: "${cleanNote}"` : ''}`
        : `${reviewerName} rejected "${dsName}" analysis: "${cleanNote}"`,
      tone: status === 'approved' ? 'ok' : 'danger',
      category: 'approval',
      targetPage: status === 'approved' ? 'reports' : 'analyses',
      refId: String(approval._id),
    });

    res.json({ request: mapRequest(populated) });
  } catch (err) {
    res.status(500).json({ message: 'Could not update analysis item.' });
  }
});

// PUT /api/analysis-requests/:id/notes — admin only
router.put('/:id/notes', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { priority, reviewNotes } = req.body;
    const approval = await AnalysisRequest.findById(req.params.id);
    if (!approval) return res.status(404).json({ message: 'Approval item not found.' });

    if (priority !== undefined) approval.priority = priority;
    if (reviewNotes !== undefined) approval.reviewNotes = reviewNotes;
    await approval.save();

    const populated = await populateApproval(AnalysisRequest.findById(approval._id));
    const reviewerName = populated.reviewedBy?.name || req.user?.name || 'Admin';
    const dsName = populated.dataset?.fileName || 'Dataset';

    await notifyTeamAndOwner({
      ownerId: approval.owner,
      teamId: approval.teamId,
      excludeUserId: req.userId,
      title: status === 'approved' ? 'Analysis & Reports Approved' : 'Analysis Approval Rejected',
      message: status === 'approved'
        ? `${reviewerName} approved "${dsName}" analysis, Report & Visual Report.${cleanNote ? ` Note: "${cleanNote}"` : ''}`
        : `${reviewerName} rejected "${dsName}" analysis: "${cleanNote}"`,
      tone: status === 'approved' ? 'ok' : 'danger',
      category: 'approval',
      targetPage: status === 'approved' ? 'reports' : 'analyses',
      refId: String(approval._id),
    });

    res.json({ request: mapRequest(populated) });
  } catch (err) {
    res.status(500).json({ message: 'Could not update review notes.' });
  }
});

export default router;

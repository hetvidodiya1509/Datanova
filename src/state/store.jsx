import { createContext, useContext, useReducer, useCallback, useMemo, useEffect, useState } from 'react';
import { STEP_ORDER, recomputeDtypes, currentStats, guessTargetColumn, runCleanStep as runCleanStepUtil } from '../lib/dataUtils';
import { authApi, getToken, clearToken } from '../lib/api';

function makeNotif({ title, message, tone = 'info', targetPage = null, read = false }) {
  return {
    id: Math.random().toString(36).slice(2, 10),
    title,
    message,
    tone,
    targetPage,
    read,
    ts: Date.now(),
  };
}

const initialCleaningStatus = { inspect: 'pending', missing: 'pending', duplicates: 'pending', encoding: 'pending', scaling: 'pending', outliers: 'pending', ready: 'pending' };

const initialState = {
  fileName: null,
  rawData: [],
  data: [],
  // Snapshot of `data` taken right after the "encoding" step finishes — the
  // last point where values are still real/human-readable, before scaling
  // and outlier-capping turn them into z-scores. Reports/Visual Reports use
  // this instead of `data` so numbers in the report are actually meaningful.
  preScaleData: [],
  preScaleColumns: [],
  columns: [],
  dtypes: {},
  targetColumn: null,
  cleaningStatus: initialCleaningStatus,
  cleaningDetails: {},
  before: { missing: 0, duplicates: 0 },
  activeCleanStep: 'inspect',
  preview: { page: 1, pageSize: 8, search: '', sortCol: null, sortDir: 1 },
  trainedModels: [],
  bestModel: null,
  featureCols: [],
  classes: null,
  activityLog: [],
  trainedOnRows: 0,
  training: { running: false, progress: 0, log: [] },
  savedDatasetId: null, // MongoDB _id once this dataset has been saved (post-cleaning)

  role: 'user',
  currentUserId: 'u1',
  authed: false,
  authUser: null,
  accountType: 'team',
  plan: 'free',
  planExpiresAt: null,
  theme: 'dark',
  accent: 0,

  teams: [
    { id: 't1', name: 'Marketing Team', description: 'Campaign performance and customer segmentation.', leaderId: 'u2', memberIds: ['u1', 'u2'], stats: { datasets: 14, pendingCert: 2, completedAnalyses: 9, reports: 6 } },
    { id: 't2', name: 'Finance Team', description: 'Risk scoring, forecasting and loan analytics.', leaderId: 'u4', memberIds: ['u3', 'u4'], stats: { datasets: 21, pendingCert: 1, completedAnalyses: 15, reports: 11 } },
    { id: 't3', name: 'Sales Team', description: 'Pipeline forecasting and territory performance.', leaderId: 'u5', memberIds: ['u5'], stats: { datasets: 9, pendingCert: 0, completedAnalyses: 6, reports: 4 } },
    { id: 't4', name: 'HR Team', description: 'Attrition and workforce analytics.', leaderId: 'u6', memberIds: ['u6'], stats: { datasets: 5, pendingCert: 1, completedAnalyses: 3, reports: 2 } },
  ],
  users: [
    { id: 'u1', name: 'Hetvi Thakkar', email: 'hetvi.t@datanova.demo', teamId: 't1', roleTitle: 'Analyst' },
    { id: 'u2', name: 'Aarav Shah', email: 'aarav.s@datanova.demo', teamId: 't1', roleTitle: 'Team Leader' },
    { id: 'u3', name: 'Priya Mehta', email: 'priya.m@datanova.demo', teamId: 't2', roleTitle: 'Analyst' },
    { id: 'u4', name: 'Kunal Verma', email: 'kunal.v@datanova.demo', teamId: 't2', roleTitle: 'Team Leader' },
    { id: 'u5', name: 'Riya Patel', email: 'riya.p@datanova.demo', teamId: 't3', roleTitle: 'Team Leader' },
    { id: 'u6', name: 'Dev Solanki', email: 'dev.s@datanova.demo', teamId: 't4', roleTitle: 'Team Leader' },
  ],

  templates: [
    { id: 'tpl1', name: 'Customer Churn Prediction', description: 'Identify customers likely to cancel or stop using a service.', recommendedModel: 'Random Forest', suggestedTarget: 'churned', notes: 'Works best with tenure, usage frequency and support-ticket history as features.', published: true },
    { id: 'tpl2', name: 'Loan Risk Assessment', description: 'Score loan applications by likelihood of default.', recommendedModel: 'Logistic Regression', suggestedTarget: 'defaulted', notes: 'Keep income and credit-history fields — they usually carry the most signal.', published: true },
    { id: 'tpl3', name: 'Sales Forecasting', description: 'Classify deals as likely to close won vs lost.', recommendedModel: 'Random Forest', suggestedTarget: 'deal_won', notes: 'Deal size, sales stage and account age tend to matter most.', published: true },
    { id: 'tpl4', name: 'Employee Attrition', description: 'Flag employees at risk of leaving the organization.', recommendedModel: 'Decision Tree', suggestedTarget: 'left_company', notes: 'Interpretability matters here — a tree is easier to explain to HR stakeholders.', published: true },
    { id: 'tpl5', name: 'Fraud Detection', description: 'Detect suspicious or fraudulent transactions.', recommendedModel: 'Random Forest', suggestedTarget: 'is_fraud', notes: 'Expect strong class imbalance — check the class balance insight before training.', published: false },
  ],
  selectedTemplateId: null,

  datasetCertification: { status: 'draft', rejectionReason: null, submittedAt: null },
  certificationQueue: [
    { id: 'ds-mock-1', isLive: false, name: 'Q2_Marketing_Leads.csv', owner: 'Aarav Shah', team: 'Marketing Team', uploadDate: '2026-07-20', rows: 5400, cols: 12, missing: 210, duplicates: 18, cleaningStatus: 'Complete', status: 'pending', rejectionReason: null },
    { id: 'ds-mock-2', isLive: false, name: 'Loan_Applications_2026.csv', owner: 'Priya Mehta', team: 'Finance Team', uploadDate: '2026-07-15', rows: 12800, cols: 16, missing: 340, duplicates: 52, cleaningStatus: 'Complete', status: 'certified', rejectionReason: null },
  ],

  analysisRequest: { status: 'none', templateId: null, priority: 'Medium', reviewNotes: '', rejectionReason: null },
  analysisRequestQueue: [
    { id: 'req-mock-1', isLive: false, name: 'Sales_Pipeline_Q3.csv', owner: 'Riya Patel', team: 'Sales Team', templateName: 'Sales Forecasting', priority: 'High', reviewNotes: '', status: 'pending', rejectionReason: null },
  ],

  adminActivityFeed: [
    { text: 'Template "Fraud Detection" saved as draft', ts: Date.now() - 1000 * 60 * 60 * 5 },
    { text: 'Dataset "Loan_Applications_2026.csv" certified', ts: Date.now() - 1000 * 60 * 60 * 22 },
    { text: 'Team "HR Team" created', ts: Date.now() - 1000 * 60 * 60 * 48 },
  ],

  notifications: [],
  preferences: { autoExport: false, includeMeta: true },
  toasts: [],
};

function reducer(state, action) {
  switch (action.type) {
    case 'SET_ROLE':
      return { ...state, role: action.role };

    case 'LOGIN': {
      // action.user now comes from MongoDB via the backend (see Login.jsx),
      // and carries a real id/role/accountType instead of being invented client-side.
      const loginRole = action.role || state.role;
      const loginAccountType = action.accountType || state.accountType;
      const welcomeNotif = loginRole === 'admin'
        ? makeNotif({
            title: 'Admin Control Center Ready',
            message: 'Review pending dataset certifications and team analysis requests.',
            tone: 'info',
            targetPage: 'certification',
          })
        : loginAccountType === 'solo'
          ? makeNotif({
              title: 'Solo Workspace Active',
              message: 'Datasets auto-certify after cleaning — upload a CSV to start modeling immediately.',
              tone: 'ok',
              targetPage: 'datasets',
            })
          : makeNotif({
              title: 'Team Workspace Active',
              message: 'Clean your datasets and submit them for admin certification before modeling.',
              tone: 'info',
              targetPage: 'datasets',
            });
      return {
        ...state, authed: true, role: loginRole, authUser: action.user,
        accountType: loginAccountType,
        plan: action.user?.plan || 'free',
        planExpiresAt: action.user?.planExpiresAt || null,
        notifications: [welcomeNotif],
        activityLog: [{ text: `Signed in as ${action.user.name}`, tone: 'ok', ts: Date.now() }, ...state.activityLog].slice(0, 12),
      };
    }

    case 'SET_PLAN': {
      const planUpper = action.plan.toUpperCase();
      return {
        ...state,
        plan: action.plan,
        planExpiresAt: action.planExpiresAt || null,
        authUser: state.authUser ? { ...state.authUser, plan: action.plan, planExpiresAt: action.planExpiresAt } : null,
        notifications: [
          makeNotif({
            title: `${planUpper} Plan Activated`,
            message: `Your subscription is now on the ${planUpper} tier.`,
            tone: 'ok',
            targetPage: 'pricing',
          }),
          ...state.notifications,
        ].slice(0, 15),
        activityLog: [{ text: `Subscription upgraded to ${planUpper} plan`, tone: 'ok', ts: Date.now() }, ...state.activityLog].slice(0, 12),
      };
    }

    case 'LOGOUT':
      clearToken();
      return { ...state, authed: false, authUser: null, plan: 'free', planExpiresAt: null, notifications: [], toasts: [] };

    case 'SET_THEME':
      return { ...state, theme: action.theme };
    case 'SET_ACCENT':
      return { ...state, accent: action.accent };
    case 'SET_PREFERENCE':
      return { ...state, preferences: { ...state.preferences, [action.key]: action.value } };

    case 'LOAD_CSV': {
      const { fileName, rows, columns } = action.payload;
      const dtypes = recomputeDtypes(columns, rows);
      const st = currentStats(rows, columns, dtypes);
      return {
        ...state,
        fileName,
        rawData: rows,
        data: rows,
        preScaleData: [], preScaleColumns: [], // reset — captured fresh once encoding runs
        columns,
        dtypes,
        before: { missing: st.missing, duplicates: st.duplicates },
        cleaningStatus: { ...initialCleaningStatus },
        cleaningDetails: {},
        targetColumn: guessTargetColumn(columns, dtypes),
        trainedModels: [], bestModel: null,
        activeCleanStep: 'inspect',
        preview: { page: 1, pageSize: 8, search: '', sortCol: null, sortDir: 1 },
        savedDatasetId: null, // fresh upload — not saved to the backend yet
      };
    }

    // Loads a dataset previously saved to MongoDB (already cleaned) back
    // into the working state, so the user can pick up where they left off.
    case 'LOAD_SAVED_DATASET': {
      const d = action.payload;
      return {
        ...state,
        fileName: d.fileName,
        rawData: d.data,
        data: d.data,
        // Falls back to d.data/d.columns for datasets saved before this
        // field existed, so older saved datasets don't break — reports on
        // those will just be less precise until re-saved.
        preScaleData: (d.preScaleData && d.preScaleData.length) ? d.preScaleData : d.data,
        preScaleColumns: (d.preScaleColumns && d.preScaleColumns.length) ? d.preScaleColumns : d.columns,
        columns: d.columns,
        dtypes: d.dtypes || {},
        targetColumn: d.targetColumn || null,
        before: d.before || { missing: 0, duplicates: 0 },
        cleaningStatus: (d.cleaningStatus && Object.keys(d.cleaningStatus).length) ? d.cleaningStatus : { ...initialCleaningStatus },
        cleaningDetails: d.cleaningDetails || {},
        activeCleanStep: 'inspect',
        datasetCertification: d.certification || { status: 'draft', rejectionReason: null, submittedAt: null },
        trainedModels: d.trainedModels || [], bestModel: d.bestModel || null,
        featureCols: d.featureCols || [], classes: d.classes || null, trainedOnRows: d.trainedOnRows || 0,
        preview: { page: 1, pageSize: 8, search: '', sortCol: null, sortDir: 1 },
        savedDatasetId: d.id,
      };
    }

    // Marks the current in-progress dataset as persisted, after a successful save.
    case 'SET_SAVED_DATASET_ID':
      return { ...state, savedDatasetId: action.id, datasetCertification: action.certification || state.datasetCertification };

    case 'RUN_CLEAN_STEP': {
      const key = action.key;
      const idx = STEP_ORDER.indexOf(key);
      for (let i = 0; i < idx; i++) {
        if (state.cleaningStatus[STEP_ORDER[i]] !== 'done') return state; // guard, UI also checks
      }
      const result = runCleanStepUtil(key, { data: state.data, columns: state.columns, dtypes: state.dtypes, targetColumn: state.targetColumn });
      const dtypes = recomputeDtypes(result.columns, result.data);
      const nextIdx = STEP_ORDER.indexOf(key) + 1;
      const isSolo = state.accountType === 'solo';
      const datasetCertification = (key === 'ready' && isSolo)
        ? { status: 'certified', rejectionReason: null, submittedAt: Date.now() }
        : state.datasetCertification;
      // Snapshot the data right as "encoding" finishes — fully cleaned
      // (missing handled, duplicates gone, categoricals encoded) but still
      // in real units, before "scaling" turns everything into z-scores.
      // This is what Reports/Visual Reports use instead of the final data.
      const preScaleSnapshot = key === 'encoding'
        ? { preScaleData: result.data, preScaleColumns: result.columns }
        : {};
      return {
        ...state,
        data: result.data,
        columns: result.columns,
        dtypes,
        ...preScaleSnapshot,
        cleaningDetails: { ...state.cleaningDetails, [key]: result.detail },
        cleaningStatus: { ...state.cleaningStatus, [key]: 'done' },
        activeCleanStep: STEP_ORDER[nextIdx] || key,
        datasetCertification,
        notifications: key === 'ready'
          ? [
              makeNotif({
                title: isSolo ? 'Dataset Ready & Auto-Certified' : 'Dataset Cleaning Complete',
                message: isSolo
                  ? `"${state.fileName}" is cleaned and ready for model training.`
                  : `"${state.fileName}" is cleaned and ready to submit for certification.`,
                tone: 'ok',
                targetPage: 'analyses',
              }),
              ...state.notifications,
            ].slice(0, 15)
          : state.notifications,
        activityLog: [
          ...(key === 'ready' && isSolo ? [{ text: 'Solo account — dataset auto-certified, no approval needed', tone: 'ok', ts: Date.now() }] : []),
          { text: result.logMessage, tone: 'ok', ts: Date.now() },
          ...state.activityLog,
        ].slice(0, 12),
      };
    }

    case 'SET_ACTIVE_CLEAN_STEP':
      return { ...state, activeCleanStep: action.key };

    case 'SET_TARGET_COLUMN':
      return { ...state, targetColumn: action.col };

    case 'SET_PREVIEW':
      return { ...state, preview: { ...state.preview, ...action.payload } };

    case 'LOG_ACTIVITY':
      return { ...state, activityLog: [{ text: action.text, tone: action.tone || 'ok', ts: Date.now() }, ...state.activityLog].slice(0, 12) };

    case 'TRAINING_START':
      return { ...state, training: { running: true, progress: 0, log: [] } };
    case 'TRAINING_LOG':
      return { ...state, training: { ...state.training, log: [...state.training.log, action.entry] } };
    case 'TRAINING_PROGRESS':
      return { ...state, training: { ...state.training, progress: action.pct } };
    case 'TRAINING_DONE':
      return {
        ...state,
        training: { ...state.training, running: false },
        trainedModels: action.payload.results,
        bestModel: action.payload.bestModel,
        featureCols: action.payload.featureCols,
        classes: action.payload.classes,
        trainedOnRows: action.payload.trainedOnRows,
        notifications: action.payload.bestModel
          ? [
              makeNotif({
                title: 'Model Training Complete',
                message: `Best model: ${action.payload.bestModel.name} (${(action.payload.bestModel.metrics.accuracy * 100).toFixed(1)}% accuracy).`,
                tone: 'ok',
                targetPage: 'analyses',
              }),
              ...state.notifications,
            ].slice(0, 15)
          : state.notifications,
      };

    case 'SELECT_TEMPLATE':
      return { ...state, selectedTemplateId: action.id };

    case 'SUBMIT_CERTIFICATION':
      return {
        ...state,
        datasetCertification: { status: 'pending', rejectionReason: null, submittedAt: Date.now() },
        notifications: [
          makeNotif({
            title: 'Certification Submitted',
            message: `"${state.fileName}" was sent for admin certification.`,
            tone: 'info',
            targetPage: 'datasets',
          }),
          ...state.notifications,
        ].slice(0, 15),
      };

    case 'CERT_QUEUE_DECISION': {
      const { id, status, reason } = action;
      const certificationQueue = state.certificationQueue.map((c) => (c.id === id ? { ...c, status, rejectionReason: reason || null } : c));
      const item = state.certificationQueue.find((c) => c.id === id);
      const datasetCertification = item?.isLive ? { status, rejectionReason: reason || null, submittedAt: state.datasetCertification.submittedAt } : state.datasetCertification;
      return {
        ...state, certificationQueue, datasetCertification,
        adminActivityFeed: [{ text: action.logText, ts: Date.now() }, ...state.adminActivityFeed].slice(0, 15),
      };
    }

    case 'CERT_LIVE_DECISION':
      return {
        ...state,
        datasetCertification: { status: action.status, rejectionReason: action.reason || null, submittedAt: state.datasetCertification.submittedAt },
        adminActivityFeed: [{ text: action.logText, ts: Date.now() }, ...state.adminActivityFeed].slice(0, 15),
      };

    case 'SUBMIT_ANALYSIS_REQUEST':
      return { ...state, analysisRequest: { status: 'pending', templateId: action.templateId, priority: 'Medium', reviewNotes: '', rejectionReason: null } };

    case 'REQ_QUEUE_DECISION': {
      const { id, status, reason } = action;
      const analysisRequestQueue = state.analysisRequestQueue.map((r) => (r.id === id ? { ...r, status, rejectionReason: reason || null } : r));
      const item = state.analysisRequestQueue.find((r) => r.id === id);
      const analysisRequest = item?.isLive ? { ...state.analysisRequest, status, rejectionReason: reason || null } : state.analysisRequest;
      return {
        ...state, analysisRequestQueue, analysisRequest,
        adminActivityFeed: [{ text: action.logText, ts: Date.now() }, ...state.adminActivityFeed].slice(0, 15),
      };
    }

    case 'REQ_QUEUE_NOTES': {
      const { id, priority, reviewNotes } = action;
      const analysisRequestQueue = state.analysisRequestQueue.map((r) => (r.id === id ? { ...r, priority, reviewNotes } : r));
      const item = state.analysisRequestQueue.find((r) => r.id === id);
      const analysisRequest = item?.isLive ? { ...state.analysisRequest, priority, reviewNotes } : state.analysisRequest;
      return { ...state, analysisRequestQueue, analysisRequest };
    }

    case 'MARK_NOTIFICATIONS_READ':
      return {
        ...state,
        notifications: state.notifications.map((n) => (!action.id || n.id === action.id ? { ...n, read: true } : n)),
      };
    case 'CLEAR_NOTIFICATIONS':
      return { ...state, notifications: [] };

    case 'ADD_TOAST':
      return { ...state, toasts: [...state.toasts, { id: action.id, msg: action.msg, createdAt: Date.now() }] };
    case 'REMOVE_TOAST':
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };

    default:
      return state;
  }
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  // Tracks whether we've finished checking for an existing MongoDB-backed
  // session on page load, so the Login screen doesn't flash before we know.
  const [authChecking, setAuthChecking] = useState(true);

  const toast = useCallback((msg) => {
    const id = Math.random().toString(36).slice(2);
    dispatch({ type: 'ADD_TOAST', id, msg });
    setTimeout(() => dispatch({ type: 'REMOVE_TOAST', id }), 2600);
  }, []);

  // On first load, if a token is saved from a previous session, ask the
  // backend who it belongs to and log back in automatically. If the token
  // is missing/expired, this just quietly leaves the user on the Login page.
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    authApi.me()
      .then(({ user }) => {
        dispatch({ type: 'LOGIN', role: user.role, accountType: user.accountType, user });
      })
      .catch(() => {
        clearToken();
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const helpers = useMemo(() => ({
    findTeam: (id) => state.teams.find((t) => t.id === id),
    findUser: (id) => state.users.find((u) => u.id === id),
    teamMembers: (teamId) => {
      const team = state.teams.find((t) => t.id === teamId);
      return team ? team.memberIds.map((id) => state.users.find((u) => u.id === id)).filter(Boolean) : [];
    },
    currentUser: () => state.authUser || state.users.find((u) => u.id === state.currentUserId),
    currentTeam: () => {
      const u = state.users.find((u2) => u2.id === state.currentUserId);
      return u ? state.teams.find((t) => t.id === u.teamId) : null;
    },
    hasData: () => state.data && state.data.length > 0,
    isReady: () => state.cleaningStatus.ready === 'done',
    hasModel: () => !!state.bestModel,
    isSolo: () => state.accountType === 'solo',
    isPro: () => state.plan === 'pro' || state.plan === 'enterprise' || state.role === 'admin',
    isEnterprise: () => state.plan === 'enterprise' || state.role === 'admin',
    isFree: () => state.plan === 'free' && state.role !== 'admin',
  }), [state]);

  const value = useMemo(() => ({ state, dispatch, toast, authChecking, ...helpers }), [state, toast, authChecking, helpers]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
import { createContext, useContext, useReducer, useCallback, useMemo, useEffect, useState, useRef } from 'react';
import { STEP_ORDER, recomputeDtypes, currentStats, guessTargetColumn, runCleanStep as runCleanStepUtil } from '../lib/dataUtils';
import {
  authApi, teamsApi, usersApi, datasetsApi, analysisRequestsApi, reportsApi, notificationsApi,
  getToken, clearToken, setUnauthorizedHandler,
} from '../lib/api';

const TEMPLATES_STORAGE_KEY = 'datanova_custom_templates_v1';

const BUILTIN_TEMPLATES = [
  { id: 'tpl1', name: 'Customer Churn Prediction', description: 'Identify customers likely to cancel or stop using a service.', recommendedModel: 'Random Forest', suggestedTarget: 'churned', notes: 'Works best with tenure, usage frequency and support-ticket history as features.', published: true, isBuiltin: true },
  { id: 'tpl2', name: 'Loan Risk Assessment', description: 'Score loan applications by likelihood of default.', recommendedModel: 'Logistic Regression', suggestedTarget: 'defaulted', notes: 'Keep income and credit-history fields — they usually carry the most signal.', published: true, isBuiltin: true },
  { id: 'tpl3', name: 'Sales Forecasting', description: 'Classify deals as likely to close won vs lost.', recommendedModel: 'Random Forest', suggestedTarget: 'deal_won', notes: 'Deal size, sales stage and account age tend to matter most.', published: true, isBuiltin: true },
  { id: 'tpl4', name: 'Employee Attrition', description: 'Flag employees at risk of leaving the organization.', recommendedModel: 'Decision Tree', suggestedTarget: 'left_company', notes: 'Interpretability matters here — a tree is easier to explain to HR stakeholders.', published: true, isBuiltin: true },
];

function loadCustomTemplates() {
  try {
    const raw = localStorage.getItem(TEMPLATES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomTemplates(list) {
  try {
    localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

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
  savedDatasetId: null,
  savedDatasetReadOnly: false,

  role: 'user',
  authed: false,
  authUser: null,
  accountType: 'solo',
  plan: 'free',
  planExpiresAt: null,
  theme: 'dark',
  accent: 0,

  // Real API-backed collections (never mocked)
  teams: [],
  users: [],
  datasetsList: [],
  certificationQueue: [],
  analysisRequestQueue: [],
  myRequests: [],
  reportsList: [],

  templates: [...BUILTIN_TEMPLATES, ...loadCustomTemplates()],
  selectedTemplateId: null,

  datasetCertification: { status: 'draft', rejectionReason: null, reviewNote: null, reviewedByName: null, reviewedAt: null, submittedAt: null },
  analysisRequest: { status: 'none', templateId: null, priority: 'Medium', reviewNotes: '', rejectionReason: null },

  notifications: [],
  notifPopups: [],
  preferences: { autoExport: false, includeMeta: true },
  toasts: [],
};

function reducer(state, action) {
  switch (action.type) {
    case 'LOGIN': {
      const loginRole = action.user?.role || action.role || 'user';
      const loginAccountType = action.user?.accountType || action.accountType || 'solo';
      const welcomeNotif = loginRole === 'admin'
        ? makeNotif({
            title: 'Admin Control Center Ready',
            message: 'Review pending dataset certifications and completed analysis approvals.',
            tone: 'info',
            targetPage: 'certification',
            read: true,
          })
        : loginAccountType === 'solo'
          ? makeNotif({
              title: 'Solo Workspace Active',
              message: 'Datasets auto-certify after cleaning — upload a CSV to start modeling immediately.',
              tone: 'ok',
              targetPage: 'datasets',
              read: true,
            })
          : makeNotif({
              title: 'Team Workspace Active',
              message: action.user?.teamId
                ? 'Clean your datasets and submit them for admin certification before modeling.'
                : 'You are not assigned to a team yet — contact your administrator.',
              tone: 'info',
              targetPage: action.user?.teamId ? 'datasets' : 'teams',
              read: true,
            });
      return {
        ...state,
        authed: true,
        role: loginRole,
        authUser: action.user,
        accountType: loginAccountType,
        plan: action.user?.plan || 'free',
        planExpiresAt: action.user?.planExpiresAt || null,
        notifications: [welcomeNotif],
        activityLog: [{ text: `Signed in as ${action.user.name}`, tone: 'ok', ts: Date.now() }, ...state.activityLog].slice(0, 12),
      };
    }

    case 'UPDATE_AUTH_USER':
      return {
        ...state,
        authUser: action.user ? { ...state.authUser, ...action.user } : state.authUser,
        role: action.user?.role || state.role,
        accountType: action.user?.accountType || state.accountType,
      };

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
      return {
        ...initialState,
        theme: state.theme,
        accent: state.accent,
        preferences: state.preferences,
        templates: [...BUILTIN_TEMPLATES, ...loadCustomTemplates()],
      };

    case 'SET_THEME':
      return { ...state, theme: action.theme };
    case 'SET_ACCENT':
      return { ...state, accent: action.accent };
    case 'SET_PREFERENCE':
      return { ...state, preferences: { ...state.preferences, [action.key]: action.value } };

    case 'SET_TEAMS':
      return { ...state, teams: action.teams || [] };
    case 'SET_USERS':
      return { ...state, users: action.users || [] };
    case 'SET_DATASETS_LIST':
      return { ...state, datasetsList: action.datasets || [] };
    case 'SET_CERT_QUEUE':
      return { ...state, certificationQueue: action.queue || [] };
    case 'SET_REQ_QUEUE':
      return { ...state, analysisRequestQueue: action.requests || [] };
    case 'SET_MY_REQUESTS':
      return { ...state, myRequests: action.requests || [] };
    case 'SET_REPORTS_LIST':
      return { ...state, reportsList: action.reports || [] };

    case 'ADD_CUSTOM_TEMPLATE': {
      const custom = state.templates.filter((t) => !t.isBuiltin);
      const nextCustom = [action.template, ...custom];
      saveCustomTemplates(nextCustom);
      return {
        ...state,
        templates: [...BUILTIN_TEMPLATES, ...nextCustom],
        selectedTemplateId: action.template.id,
      };
    }

    case 'DELETE_CUSTOM_TEMPLATE': {
      const custom = state.templates.filter((t) => !t.isBuiltin && t.id !== action.id);
      saveCustomTemplates(custom);
      return {
        ...state,
        templates: [...BUILTIN_TEMPLATES, ...custom],
        selectedTemplateId: state.selectedTemplateId === action.id ? null : state.selectedTemplateId,
      };
    }

    case 'LOAD_CSV': {
      const { fileName, rows, columns } = action.payload;
      const dtypes = recomputeDtypes(columns, rows);
      const st = currentStats(rows, columns, dtypes);
      return {
        ...state,
        fileName,
        rawData: rows,
        data: rows,
        preScaleData: [],
        preScaleColumns: [],
        columns,
        dtypes,
        before: { missing: st.missing, duplicates: st.duplicates },
        cleaningStatus: { ...initialCleaningStatus },
        cleaningDetails: {},
        targetColumn: guessTargetColumn(columns, dtypes),
        trainedModels: [],
        bestModel: null,
        activeCleanStep: 'inspect',
        preview: { page: 1, pageSize: 8, search: '', sortCol: null, sortDir: 1 },
        savedDatasetId: null,
        savedDatasetReadOnly: false,
        datasetCertification: { status: 'draft', rejectionReason: null, reviewNote: null, reviewedByName: null, reviewedAt: null, submittedAt: null },
      };
    }

    case 'LOAD_SAVED_DATASET': {
      const d = action.payload;
      return {
        ...state,
        fileName: d.fileName,
        rawData: d.data,
        data: d.data,
        preScaleData: (d.preScaleData && d.preScaleData.length) ? d.preScaleData : d.data,
        preScaleColumns: (d.preScaleColumns && d.preScaleColumns.length) ? d.preScaleColumns : d.columns,
        columns: d.columns,
        dtypes: d.dtypes || {},
        targetColumn: d.targetColumn || null,
        before: d.before || { missing: 0, duplicates: 0 },
        cleaningStatus: (d.cleaningStatus && Object.keys(d.cleaningStatus).length) ? d.cleaningStatus : { ...initialCleaningStatus },
        cleaningDetails: d.cleaningDetails || {},
        activeCleanStep: 'inspect',
        datasetCertification: d.certification || { status: 'draft', rejectionReason: null, reviewNote: null, submittedAt: null },
        trainedModels: d.trainedModels || [],
        bestModel: d.bestModel || null,
        featureCols: d.featureCols || [],
        classes: d.classes || null,
        trainedOnRows: d.trainedOnRows || 0,
        preview: { page: 1, pageSize: 8, search: '', sortCol: null, sortDir: 1 },
        savedDatasetId: d.id,
        savedDatasetReadOnly: d.isOwner === false,
      };
    }

    case 'SET_SAVED_DATASET_ID':
      return {
        ...state,
        savedDatasetId: action.id,
        savedDatasetReadOnly: false,
        datasetCertification: action.certification || state.datasetCertification,
      };

    case 'RUN_CLEAN_STEP': {
      const key = action.key;
      const idx = STEP_ORDER.indexOf(key);
      for (let i = 0; i < idx; i++) {
        if (state.cleaningStatus[STEP_ORDER[i]] !== 'done') return state;
      }
      const result = runCleanStepUtil(key, { data: state.data, columns: state.columns, dtypes: state.dtypes, targetColumn: state.targetColumn });
      const dtypes = recomputeDtypes(result.columns, result.data);
      const nextIdx = STEP_ORDER.indexOf(key) + 1;
      const isSolo = state.accountType === 'solo';
      const datasetCertification = (key === 'ready' && isSolo)
        ? { status: 'certified', rejectionReason: null, reviewNote: null, submittedAt: Date.now() }
        : state.datasetCertification;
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
                  : `"${state.fileName}" is cleaned and ready to save and submit for certification.`,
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
        datasetCertification: { status: 'pending', rejectionReason: null, reviewNote: null, submittedAt: Date.now() },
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

    case 'SET_SERVER_NOTIFICATIONS': {
      const serverList = (action.notifications || []).map((n) => ({ ...n, server: true }));
      const prevServer = state.notifications.filter((n) => n.server);
      const unchanged =
        serverList.length === prevServer.length
        && serverList.every((n, i) =>
          prevServer[i]
          && prevServer[i].id === n.id
          && prevServer[i].ts === n.ts
          && prevServer[i].read === n.read
          && prevServer[i].message === n.message
        );
      if (unchanged) return state;

      const localOnly = state.notifications.filter((n) => !n.server);
      const merged = [...serverList, ...localOnly]
        .sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .slice(0, 30);
      return { ...state, notifications: merged };
    }

    case 'ADD_NOTIF_POPUP': {
      const incoming = action.popup;
      if (!incoming) return state;
      const deduped = state.notifPopups.filter((p) => p.id !== incoming.id);
      return { ...state, notifPopups: [incoming, ...deduped].slice(0, 3) };
    }
    case 'REMOVE_NOTIF_POPUP':
      return { ...state, notifPopups: state.notifPopups.filter((p) => p.id !== action.id) };

    case 'MARK_NOTIFICATIONS_READ':
      return {
        ...state,
        notifications: state.notifications.map((n) => (!action.id || n.id === action.id ? { ...n, read: true } : n)),
      };
    case 'CLEAR_NOTIFICATIONS':
      return { ...state, notifications: [], notifPopups: [] };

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
  const [authChecking, setAuthChecking] = useState(true);
  const seenNotifKeysRef = useRef(new Set());
  const initialNotifSyncedRef = useRef(false);

  const toast = useCallback((msg) => {
    const id = Math.random().toString(36).slice(2);
    dispatch({ type: 'ADD_TOAST', id, msg });
    setTimeout(() => dispatch({ type: 'REMOVE_TOAST', id }), 2800);
  }, []);

  // Wire global 401 expiry handler
  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      dispatch({ type: 'LOGOUT' });
      toast(msg || 'Session expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [toast]);

  // Restore session from stored JWT on page load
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

  // Load only the collections the logged-in role is permitted to receive
  const refreshRoleData = useCallback(async (userOverride) => {
    const activeUser = userOverride || state.authUser;
    if (!activeUser || activeUser.mustChangePassword) return;

    try {
      if (activeUser.role === 'admin') {
        const [teamsRes, usersRes, certRes, reqRes, dsRes, repRes] = await Promise.allSettled([
          teamsApi.list(),
          usersApi.list(),
          datasetsApi.certificationQueue(),
          analysisRequestsApi.queue(),
          datasetsApi.list(),
          reportsApi.list(),
        ]);
        if (teamsRes.status === 'fulfilled') dispatch({ type: 'SET_TEAMS', teams: teamsRes.value.teams });
        if (usersRes.status === 'fulfilled') dispatch({ type: 'SET_USERS', users: usersRes.value.users });
        if (certRes.status === 'fulfilled') dispatch({ type: 'SET_CERT_QUEUE', queue: certRes.value.queue });
        if (reqRes.status === 'fulfilled') dispatch({ type: 'SET_REQ_QUEUE', requests: reqRes.value.requests });
        if (dsRes.status === 'fulfilled') dispatch({ type: 'SET_DATASETS_LIST', datasets: dsRes.value.datasets });
        if (repRes.status === 'fulfilled') dispatch({ type: 'SET_REPORTS_LIST', reports: repRes.value.reports });
      } else {
        const [teamsRes, dsRes, reqRes, repRes] = await Promise.allSettled([
          teamsApi.list(),
          datasetsApi.list(),
          analysisRequestsApi.mine(),
          reportsApi.list(),
        ]);
        if (teamsRes.status === 'fulfilled') dispatch({ type: 'SET_TEAMS', teams: teamsRes.value.teams });
        if (dsRes.status === 'fulfilled') dispatch({ type: 'SET_DATASETS_LIST', datasets: dsRes.value.datasets });
        if (reqRes.status === 'fulfilled') dispatch({ type: 'SET_MY_REQUESTS', requests: reqRes.value.requests });
        if (repRes.status === 'fulfilled') dispatch({ type: 'SET_REPORTS_LIST', reports: repRes.value.reports });
      }
    } catch {
      // individual API errors are handled gracefully per page
    }
  }, [state.authUser]);

  const syncNotifications = useCallback(async (userOverride) => {
    const activeUser = userOverride || state.authUser;
    if (!activeUser || activeUser.mustChangePassword) return;
    try {
      const { notifications: serverNotifs } = await notificationsApi.list();
      const list = Array.isArray(serverNotifs) ? serverNotifs : [];
      const freshUnread = [];

      list.forEach((n) => {
        const key = `${n.id}:${n.ts}`;
        if (!seenNotifKeysRef.current.has(key)) {
          seenNotifKeysRef.current.add(key);
          if (!n.read) freshUnread.push(n);
        }
      });

      dispatch({ type: 'SET_SERVER_NOTIFICATIONS', notifications: list });

      if (!initialNotifSyncedRef.current) {
        initialNotifSyncedRef.current = true;
        freshUnread.slice(0, 2).reverse().forEach((n) => {
          dispatch({ type: 'ADD_NOTIF_POPUP', popup: { ...n, popupKey: `${n.id}:${n.ts}` } });
        });
      } else if (freshUnread.length > 0) {
        freshUnread.slice(0, 3).reverse().forEach((n) => {
          dispatch({ type: 'ADD_NOTIF_POPUP', popup: { ...n, popupKey: `${n.id}:${n.ts}` } });
        });
        if (freshUnread.some((n) => n.category === 'certification' || n.category === 'approval')) {
          refreshRoleData(activeUser);
        }
      }
    } catch {
      // silent retry on next poll
    }
  }, [state.authUser, refreshRoleData]);

  const markNotificationsRead = useCallback((id) => {
    dispatch({ type: 'MARK_NOTIFICATIONS_READ', id });
    notificationsApi.markRead(id).catch(() => {});
  }, []);

  const clearNotifications = useCallback(() => {
    dispatch({ type: 'CLEAR_NOTIFICATIONS' });
    notificationsApi.clear().catch(() => {});
  }, []);

  useEffect(() => {
    seenNotifKeysRef.current = new Set();
    initialNotifSyncedRef.current = false;
  }, [state.authed, state.authUser?.id]);

  useEffect(() => {
    if (state.authed && state.authUser && !state.authUser.mustChangePassword) {
      refreshRoleData(state.authUser);
      syncNotifications(state.authUser);

      const timer = setInterval(() => {
        syncNotifications(state.authUser);
      }, 5000);
      const onFocus = () => syncNotifications(state.authUser);
      const onVisibility = () => {
        if (document.visibilityState === 'visible') syncNotifications(state.authUser);
      };
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        clearInterval(timer);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
    return undefined;
  }, [state.authed, state.authUser?.id, state.authUser?.role, state.authUser?.teamId, state.authUser?.mustChangePassword, refreshRoleData, syncNotifications]);

  const helpers = useMemo(() => ({
    findTeam: (id) => state.teams.find((t) => String(t.id) === String(id)),
    findUser: (id) => state.users.find((u) => String(u.id) === String(id)),
    teamMembers: (teamId) => {
      const team = state.teams.find((t) => String(t.id) === String(teamId));
      return team ? (team.members || []) : [];
    },
    currentUser: () => state.authUser,
    currentTeam: () => {
      if (!state.authUser) return null;
      if (state.authUser.teamId) {
        return state.teams.find((t) => String(t.id) === String(state.authUser.teamId)) || state.teams[0] || null;
      }
      return null;
    },
    hasData: () => state.data && state.data.length > 0,
    isReady: () => state.cleaningStatus.ready === 'done',
    hasModel: () => !!state.bestModel,
    isSolo: () => state.accountType === 'solo',
    isPro: () => state.plan === 'pro' || state.plan === 'enterprise' || state.role === 'admin',
    isEnterprise: () => state.plan === 'enterprise' || state.role === 'admin',
    isFree: () => state.plan === 'free' && state.role !== 'admin',
  }), [state]);

  const value = useMemo(
    () => ({ state, dispatch, toast, authChecking, refreshRoleData, syncNotifications, markNotificationsRead, clearNotifications, ...helpers }),
    [state, toast, authChecking, refreshRoleData, syncNotifications, markNotificationsRead, clearNotifications, helpers]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

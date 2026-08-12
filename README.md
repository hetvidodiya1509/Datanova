# Datanova — React port

This is a React (Vite) conversion of the original single-file Datanova HTML/JS UI.
Every page, the CSV upload/cleaning pipeline, and the three in-browser ML models
(Logistic Regression, Decision Tree, Random Forest) were ported to real React
state instead of manual DOM manipulation, so the whole app is now reactive:
changing a dataset, running a cleaning step, or training a model re-renders
only the parts of the UI that depend on it.

## Run it

```bash
npm install
npm run dev       # local dev server with hot reload
npm run build     # production build -> dist/
```

## What changed vs. the original

- **State**: one global `useReducer` store (`src/state/store.jsx`) replaces the
  original mutable `state` object + manual `render*()` calls.
- **Pages** are real components under `src/components/pages/` — Dashboard,
  Datasets (Upload/Overview/Cleaning), Analysis (Models/Training/Results/
  Explainability/AI Insights), Reports, Templates, Users, Teams, Dataset
  Certification, Analysis Requests, Settings.
- **ML + data engineering** logic (`src/lib/ml.js`, `src/lib/dataUtils.js`) is
  the same algorithms as the original (gradient-descent logistic regression,
  CART decision tree, bagged random forest, IQR outlier capping, z-score
  scaling, one-hot encoding) — just extracted into pure, testable functions.
- **More dynamic than before**: search/sort/pagination, the cleaning pipeline,
  training progress + live log, and the admin certification/request queues
  are all driven by React state, so there's no more manually toggling CSS
  classes or re-querying the DOM — the UI simply reflects state.
- Design tokens, colors, spacing, and component styling were preserved as-is
  in `src/styles.css` so it looks the same as your original.

## Notes / simplifications

- PDF export (jsPDF) was replaced with plain-text/CSV downloads for
  simplicity — swap in `jspdf` in `src/components/pages/Reports.jsx` if you
  need real PDFs.
- Settings (theme/accent/toggles) are local UI state — wire them to the store
  if you want them to actually affect the app.
- Admin approve/reject prompts still use `window.prompt` for reasons, matching
  the original UX; swap for a modal component if you'd like something nicer.

## Solo vs Team accounts + dynamic theming (latest update)

- **Login/signup** now asks Analysts whether they're working **Solo** or as part of a **Team**
  (Admins are always treated as Team, since they manage an org). This is stored as
  `state.accountType` in `src/state/store.jsx`.
- **Solo accounts skip admin approval entirely**: once the cleaning pipeline reaches
  "Ready", the dataset is auto-certified (no "Submit for Certification" step, no
  waiting on the admin Certification/Requests queues) and training unlocks immediately.
  Team accounts keep the original certification workflow.
- **Dark mode and accent color are now real**, wired end-to-end: Settings → global
  store (`SET_THEME` / `SET_ACCENT`) → `App.jsx` applies `data-theme` on `<html>` and
  overrides the `--teal`/`--cyan`/`--gradient` CSS variables live, so every gradient,
  button, and highlight across the whole app updates instantly.
- Added ambient animated gradient blobs to the login screen and dashboard hero card,
  and staggered fade/slide-in motion on grids, stat cards, and list rows so pages feel
  less static when they load.

## Futuristic / dynamic visual pass (latest update)

- **Dark mode is now the default** — a data-engine aesthetic with a faint animated
  dot-grid backdrop, glowing card borders on hover, and glassmorphic (blurred)
  sidebar/topbar/cards. Light mode is still fully available from Settings.
- **Animated numbers everywhere that matters**: dashboard stat cards, the Results
  hero score, per-metric cards, model comparison bars, and feature-importance bars
  all count up / fill in with an eased animation instead of snapping to their
  final value (`src/components/AnimatedNumber.jsx`, `src/components/AnimatedBar.jsx`).
- **Shimmer sweep** on primary buttons, a **scanline animation** across the
  training terminal log, a **pulsing glow** behind the sidebar brand mark, and a
  slow **gradient drift** on the hero/result/AI-summary cards for ambient motion.
- Numeric readouts (stat numbers, percentages, table metrics) now render in
  JetBrains Mono for a more technical/data-console feel; in dark mode the biggest
  numbers get a subtle gradient-text treatment.

# Datanova

**Datanova** is a full-stack web platform for interactive data cleaning, in-browser machine learning, visual analytics, and team governance. Built with **React + Vite** on the frontend and **Node.js + Express + MongoDB** on the backend, it allows analysts to upload raw CSV files, run a guided preprocessing pipeline, train and compare up to 10 classification models directly in the browser, and export executive PDF reports.

---

## Key Features

### Data Cleaning & Preparation
- **Client-Side CSV Parsing:** Powered by `papaparse` with instant column type inference (`numeric`, `categorical`, `boolean`), missing value detection, and duplicate counting.
- **Guided 7-Step Pipeline:** `Inspect` → `Handle Missing Values` (mean/mode imputation) → `Remove Duplicates` → `Encode Categoricals` (one-hot encoding) → `Scale Features` (z-score standardization) → `Cap Outliers` (IQR) → `Mark Ready`.
- **Pre-Scale Snapshot:** Automatically preserves cleaned, unscaled values (`preScaleData`) right after encoding so charts and PDF reports remain in human-readable units.

### In-Browser Machine Learning (`src/lib/ml.js`)
- Evaluates binary classification models entirely in the browser using **stratified k-fold cross-validation** and computes feature importances (model-native or permutation importance).
- **Standard Suite (5 Models — Free Tier):**
  - Logistic Regression
  - Decision Tree (CART)
  - Random Forest
  - Naive Bayes (Gaussian)
  - k-Nearest Neighbors
- **Advanced Suite (10 Models — Pro / Enterprise):**
  - Extra Trees
  - AdaBoost
  - Gradient Boosting
  - SVM (RBF)
  - Neural Network (hidden layer with Adam optimizer)

### Visual Dashboards & PDF Reports
- **Visual Reports (`Visuals.jsx`):** Auto-generates KPI cards, Outcome Share Donut, Outcome Distribution, Feature Signal Strength ranking, Trend Area / Rate Trend charts, Stacked Outcome Mix, and Numeric Feature Profile tables with Recharts.
- **Vector PDF Export (`visualPdf.js` & `Reports.jsx`):** Exports styled multi-page A4 PDF reports with `jsPDF` and `jspdf-autotable`, plus Cleaned CSV and Trained Model (`.json`) downloads.
- **Optional Gemini AI Summaries (`server/routes/ai.js`):** Server-side proxy that turns aggregate dataset statistics and model metrics (never raw rows) into plain-English insights when `GEMINI_API_KEY` is configured.

### Role-Based Governance, Teams & Subscriptions
- **Accounts & Security:** JWT authentication, `bcryptjs` password hashing, account status enforcement (`active` / `disabled`), and forced password change support (`mustChangePassword`).
- **Solo vs. Team & Admin Workflows:**
  - **Solo Analysts:** Cleaned datasets auto-certify for immediate model training.
  - **Team Analysts:** Cleaned datasets go through Admin Dataset Certification and Analysis Request approval before training; teammates share read-only visibility within their team.
  - **Admins:** Manage users, teams, dataset certification reviews, analysis request queues, and organization-wide report/dashboard archives.
- **Subscription Tiers:** Free, Pro, and Enterprise tiers with an interactive pricing comparison page and simulated checkout flow.

### Interface & Experience
- **Dark & Light Themes** with 4 live accent palettes (Teal, Emerald, Amber, Rose).
- **3D Living Neural Network Backdrop** (`AmbientBackdrop.jsx`) with mouse-parallax depth and a softly drifting cyan glow.
- **Collapsible Sidebar & Notification Center** for distraction-free visual inspection.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, Recharts, PapaParse, jsPDF, jsPDF-AutoTable |
| **Backend** | Node.js (ESM), Express 4, Mongoose 8, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `cors`, `dotenv` |
| **Database** | MongoDB |
| **Linting** | `oxlint` |

---

## Project Structure

```text
datanova/
├── public/                     # Static assets (favicon, icons)
├── server/                     # Express + MongoDB backend API
│   ├── config/db.js            # MongoDB connection helper
│   ├── middleware/             # requireAuth & requireAdmin JWT/DB guards
│   ├── models/                 # Mongoose schemas (User, Team, Dataset, AnalysisRequest, Report)
│   ├── routes/                 # REST endpoints (auth, users, teams, datasets, analysisRequests, reports, ai, payments)
│   ├── .env.example            # Sample backend environment variables
│   ├── package.json
│   └── server.js               # Express entry point & CORS config
├── src/
│   ├── components/
│   │   ├── pages/              # Dashboard, Datasets, Analyses, Reports, Visuals, Templates, Users, Teams, Certification, Requests, Pricing, Settings
│   │   ├── AmbientBackdrop.jsx # 3D neural network canvas backdrop
│   │   ├── CheckoutModal.jsx   # Simulated subscription checkout modal
│   │   ├── Login.jsx           # Sign-in / sign-up & role showcase
│   │   ├── Sidebar.jsx         # Collapsible role-aware navigation
│   │   ├── Topbar.jsx          # Search, theme toggle, notifications & profile trigger
│   │   └── Toasts.jsx          # Auto-dismissing toast notifications
│   ├── lib/
│   │   ├── api.js              # Frontend API client
│   │   ├── dataUtils.js        # Cleaning pipeline & stats helpers
│   │   ├── dashboardUtils.js   # KPI, chart & insight computation
│   │   ├── ml.js               # 10 in-browser ML classifiers + k-fold CV
│   │   ├── useAi.js            # Hook for /api/ai/generate
│   │   └── visualPdf.js        # Vector PDF report generator
│   ├── state/store.jsx         # Global React Context + reducer store
│   ├── App.jsx                 # App shell & route switching
│   ├── main.jsx
│   └── styles.css
├── index.html
├── package.json
└── vite.config.js
```

---

## Getting Started

### Prerequisites
- **Node.js** (v18+ recommended)
- **npm**
- **MongoDB** running locally or a MongoDB connection URI

### 1. Clone & Install Dependencies

```bash
git clone <your-repository-url>
cd datanova

# Install frontend dependencies
npm install

# Install backend dependencies
cd server
npm install
```

### 2. Configure Backend Environment

Copy `server/.env.example` to `server/.env` and update the values as needed:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/datanova
JWT_SECRET=change_this_to_a_long_random_string
CLIENT_URL=http://localhost:5173
```

Optional variables for AI-generated report narratives in `server/.env`:

```env
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=gemini-2.5-flash
```

> **Note:** In development, the backend CORS configuration allows `CLIENT_URL` as well as `http://localhost:5173` and `http://localhost:5174`. In `NODE_ENV=production`, only `CLIENT_URL` is allowed.

### 3. Run the Application

Start the backend server (from `server/`):

```bash
npm run dev
# or: npm start
```

In a second terminal, start the Vite frontend (from the project root):

```bash
npm run dev
```

Open the URL printed by Vite (typically `http://localhost:5173` or `http://localhost:5174`).

---

## Available Scripts

### Frontend (project root)
- `npm run dev` — Start the Vite development server
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview the production build locally
- `npm run lint` — Run `oxlint` across the codebase

### Backend (`server/`)
- `npm run dev` — Start Express with `nodemon`
- `npm start` — Start Express with `node server.js`

---

## Backend API Overview

| Base Path | Purpose |
| --- | --- |
| `/api/auth` | Signup (creates Analyst), login, demo login, current session (`/me`) |
| `/api/users` | Admin user management (`GET`, `POST`, `PUT`, `DELETE`, password reset) & self password change (`/me/password`) |
| `/api/teams` | Team listing (role-scoped), creation, updates, member assignment, deletion guard |
| `/api/datasets` | Save cleaned datasets, team-scoped retrieval, certification submission & admin approval queue |
| `/api/analysis-requests` | Analyst requests, admin approval/rejection, completion marking |
| `/api/reports` | Saved visual dashboards & PDF report metadata, team/admin archive access |
| `/api/ai` | Gemini text-generation proxy for dataset/model/report summaries |
| `/api/payments` | Simulated plan activation (`free`, `pro`, `enterprise`) |
| `/api/health` | Server health check |

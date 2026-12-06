# J&J Family SACCO

A full-stack **Family SACCO** (Savings and Credit Co-operative) management application designed to streamline member management, savings tracking, loan administration, and financial reporting across web and Android.

---

## 🚀 Overview

J&J Family SACCO provides an administrative dashboard and member portal backed by an **Express.js REST API**, **MongoDB Atlas** cloud persistence, **PDF financial reporting**, and **Capacitor Android** support. Both the React frontend and Express backend are configured to run together on **Render** (`https://jandj-family-sacco.onrender.com`), with optional static deployment to GitHub Pages.

---

## ✨ Key Features

- **🔐 Secure Authentication** — Role-based access (Admin / Member) with token-based session management.
- **🛡️ Password Management** — Admins and Members can change their passwords directly from the sidebar.
- **👥 Member Management** — Admins can register, edit, and manage member profiles, roles, and phone numbers.
- **💰 Savings & Deposit Tracking** — Admins can record cash deposits by selecting **Member**, **Date**, and **Amount (UGX)**, and verify Member Airtel Money deposits.
- **🏦 Loan Management** — Members can apply for loans based on eligibility (3x verified savings after 6 months); Admins can issue, approve/reject, and record loan repayments.
- **📊 Financial Dashboard** — Live overview of available cash, total verified savings, outstanding loans, total members, and recent transactions.
- **📄 Branded PDF Reports** — Preview and download Monthly Financial, Savings, and Loans reports in PDF format featuring the official J&J Family SACCO logo (with native file opening on Android).
- **📱 Web & Mobile Ready** — Responsive UI across desktop and mobile screens, plus Capacitor Android launcher icons and splash screens.

---

## 🛠️ Technology Stack

### Frontend & Mobile
| Technology | Purpose |
|---|---|
| [React 19](https://react.dev/) + [Vite 8](https://vite.dev/) | UI framework & production bundler |
| [React Router v7](https://reactrouter.com/) | Client-side routing (`HashRouter`) |
| [Lucide React](https://lucide.dev/) | UI iconography |
| [jsPDF](https://github.com/parallax/jsPDF) + `jspdf-autotable` | PDF report generation |
| [Capacitor 8](https://capacitorjs.com/) | Android app packaging & native filesystem/file-opener |
| CSS Modules & Vanilla CSS | Glassmorphism theme & responsive layout |

### Backend
| Technology | Purpose |
|---|---|
| [Node.js](https://nodejs.org/) + [Express.js](https://expressjs.com/) | REST API & production static frontend server |
| [MongoDB Atlas](https://www.mongodb.com/atlas) | Cloud database |
| [Mongoose](https://mongoosejs.com/) | MongoDB schema & query modeling |
| [dotenv](https://github.com/motdotla/dotenv) | Environment configuration |

---

## 📁 Project Structure

```text
jj-family-sacco/
├── android/                  # Capacitor Android project, launcher icons & splash screens
├── backend/                  # Express.js server & REST API
│   ├── models/               # Mongoose schemas (Member.js, Savings.js, Loan.js)
│   ├── routes/               # API routes (auth.js, members.js, savings.js, loans.js)
│   ├── package.json          # Backend dependencies
│   └── server.js             # Express entry point, MongoDB connection & static dist/ serving
├── public/                   # Static public assets (logo.png)
├── src/                      # React frontend
│   ├── assets/               # App images & official logo (logo.png, airtel-money-logo.png)
│   ├── components/           # Reusable UI components (Sidebar)
│   ├── context/              # Global state & API orchestration (SaccoContext.jsx)
│   ├── pages/                # Pages (Dashboard, Members, Savings, Loans, Reports, Login, MemberDashboard)
│   ├── services/             # Fetch API client (api.js)
│   └── App.jsx               # App routing & layout
├── .github/workflows/        # GitHub Actions workflow for GitHub Pages
├── capacitor.config.json     # Capacitor configuration
├── render.yaml               # Render Blueprint for full-stack deployment
├── vite.config.js            # Vite configuration
└── package.json              # Root scripts & frontend dependencies
```

---

## 🏃 Running Locally

1. **Install Dependencies:**
   ```bash
   npm install
   npm install --prefix backend
   ```

2. **Set up Backend Environment:**
   Create a `.env` file in `backend/`:
   ```env
   MONGODB_URI=your_mongodb_connection_string
   PORT=5000
   ```

3. **(Optional) Point Frontend to Local Backend:**
   By default, [src/services/api.js](src/services/api.js) targets `https://jandj-family-sacco.onrender.com/api`. To point local Vite dev to your local backend, create a `.env.local` file in the project root:
   ```env
   VITE_API_URL=http://localhost:5000/api
   ```

4. **Launch the App:**
   ```bash
   npm run dev
   ```
   - **Frontend**: `http://localhost:5173`
   - **Backend**: `http://localhost:5000`

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Backend health check |
| `POST` | `/api/auth/login` | User login (Admin or Member) |
| `POST` | `/api/auth/logout` | User logout |
| `POST` | `/api/auth/change-password` | Update current user password |
| `GET` | `/api/members` | List all members |
| `POST` | `/api/members` | Register a new member |
| `PUT` | `/api/members/:id` | Update member details |
| `DELETE` | `/api/members/:id` | Remove a member and related records |
| `POST` | `/api/members/airtel-money` | Submit an Airtel Money deposit for verification |
| `GET` | `/api/savings` | View all savings records |
| `POST` | `/api/savings` | Record a deposit (`memberId`, `amount`, optional `date`) |
| `PATCH` | `/api/savings/:id/verify` | Admin verification of a pending deposit |
| `GET` | `/api/loans` | View all loan records |
| `POST` | `/api/loans` | Create or apply for a loan |
| `PATCH` | `/api/loans/:id/approve` | Admin approval of a loan request |
| `PATCH` | `/api/loans/:id/reject` | Admin rejection of a loan request |
| `POST` | `/api/loans/:id/repayment` | Record a loan repayment |

---

## 🌐 Deployment (Render & GitHub Pages)

### Render (Full-Stack App & API)
Configured via [render.yaml](render.yaml) to host both the frontend UI and `/api/*` backend at `https://jandj-family-sacco.onrender.com`:
- **Root Directory**: *(leave blank / repository root)*
- **Build Command**:
  ```bash
  npm install --include=dev && npm install --prefix backend && npm run build
  ```
- **Start Command**:
  ```bash
  npm start
  ```
  *(runs `node backend/server.js`, which serves `/api/*` and the built `dist/` frontend)*
- **Environment Variables**: Set `MONGODB_URI` (and `NODE_VERSION=20`).

### GitHub Pages (Static Frontend)
Automatically built and deployed to GitHub Pages via `.github/workflows/deploy.yml` on every push to `main`.

---

## 🏗️ Building for Production

```bash
npm run build
```

The production frontend bundle is output to `dist/`. You can run the combined production server locally with:

```bash
npm start
```

---

## 📝 License

MIT License

---
*Updated: 2026-12-07*

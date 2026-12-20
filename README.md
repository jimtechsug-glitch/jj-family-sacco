# J&J Family SACCO

A full-stack **Family SACCO** (Savings and Credit Co-operative) management platform built with React, Vite, Express.js, MongoDB Atlas, and Capacitor Android — covering savings, share capital, digital guarantor loan workflows, Flutterwave Mobile Money, automated notifications, AGM reporting, and member KYC compliance.

---

## 🚀 Overview

J&J Family SACCO provides an administrative dashboard and member self-service portal backed by a **hardened Express.js REST API**, **MongoDB Atlas** cloud persistence, **PDF & multi-sheet Excel financial reporting**, and **Capacitor 8 Android** support. Both the React frontend and Express backend run together on **Render** (`https://jandj-family-sacco.onrender.com`), with optional static deployment to GitHub Pages and Android APK builds via Gradle or GitHub Actions.

---

## ✨ Key Features

- **🔐 Hardened Authentication & RBAC** — HMAC-SHA256 signed Bearer tokens, salted `scrypt` password hashing, role-based access control (`Admin` vs `Member` / self-only guards), rate limiting, security headers, and recursive NoSQL/prototype input sanitization.
- **📱 Mobile Money via Flutterwave APIs** — Initiate and verify MTN & Airtel Mobile Money Uganda payments (`Savings`, `Shares`, or `LoanRepayment`) via Flutterwave (`FLW_SECRET_KEY` + webhook signature check, with sandbox testing mode when keys are unset), plus manual Airtel Money transaction ID submission.
- **🤝 Digital Guarantor Workflows** — Members select loan products and guarantors inside the app; guarantors receive prompts to **Accept** or **Decline** digitally, and the Loan Officer is notified only once all required guarantors approve.
- **⚖️ Automated Penalties, Grace Periods & Waterfall Split** — Configurable loan products (`Normal Development Loan`, `Emergency Loan`, `School Fees Loan`, or custom products) automatically assess late fees past configured grace periods and split incoming repayments strictly across **Penalties → Interest → Principal**.
- **📈 2-Year Savings Growth Estimator** — Interactive 24-month SVG projection chart per member showing estimated savings growth and 3x loan eligibility based on observed saving consistency, monthly deposit amount, and estimated annual return.
- **📄 Instant Downloadable PDF Statements** — Members and Admins can preview or download itemized account statements (shares, savings, loan balances, interest, penalties, repayments, and KYC details) on both web and Android.
- **🔔 Automated SMS, WhatsApp & Push Notifications** — Automatic receipts (with new balances), 3-day upcoming loan installment reminders, overdue notices, monthly savings reminders, guarantor alerts, and WhatsApp quick links.
- **📊 AGM & Year-End Reports + Dividend Calculator** — One-click PDF and multi-sheet Excel (`.xls`) exports for the **Income Statement**, **Balance Sheet**, **Share Register**, **Loan Portfolio**, **Arrears/Overdue Report**, plus an interactive **Annual Dividend Calculator** with direct posting to member savings.
- **🪪 Next-of-Kin & KYC Profiles** — Store member National ID (NIN), date of birth, occupation, address, compressed passport photo, share holdings, and Next-of-Kin beneficiary details with KYC verification status.

---

## 🛠️ Technology Stack

### Frontend & Mobile
| Technology | Purpose |
|---|---|
| [React 19](https://react.dev/) + [Vite 8](https://vite.dev/) | UI framework & production bundler |
| [React Router v7](https://reactrouter.com/) | Client-side routing (`HashRouter`) |
| [Lucide React](https://lucide.dev/) | UI iconography |
| [jsPDF](https://github.com/parallax/jsPDF) + `jspdf-autotable` | Branded PDF reports & member statements |
| [Capacitor 8](https://capacitorjs.com/) | Android app packaging & native filesystem/file-opener |
| CSS Modules & Vanilla CSS | Glassmorphism UI & responsive desktop/mobile layouts |

### Backend
| Technology | Purpose |
|---|---|
| [Node.js](https://nodejs.org/) + [Express.js](https://expressjs.com/) | REST API & production static frontend server |
| [MongoDB Atlas](https://www.mongodb.com/atlas) + [Mongoose](https://mongoosejs.com/) | Cloud database & schema modeling |
| [dotenv](https://github.com/motdotla/dotenv) | Server-side environment configuration |

---

## 📁 Project Structure

```text
jj-family-sacco/
├── android/                        # Capacitor Android project, launcher icons, splash screens & Gradle build
├── backend/                        # Express.js server & REST API
│   ├── middleware/
│   │   ├── auth.js                 # HMAC-SHA256 tokens, scrypt hashing & RBAC guards
│   │   └── security.js             # Security headers, NoSQL sanitization & rate limiting
│   ├── models/                     # Mongoose schemas (Member, Savings, Loan, LoanProduct, Notification, PaymentTransaction)
│   ├── routes/                     # API routes (auth, members, savings, loans, payments, notifications, reports)
│   ├── services/
│   │   ├── loanEngine.js           # Grace periods, late penalties & Penalties→Interest→Principal waterfall
│   │   └── notificationService.js  # In-app push, SMS (Africa's Talking/Twilio), WhatsApp & reminder sweeps
│   ├── .env.example                # Server environment variable template
│   ├── package.json                # Backend dependencies
│   └── server.js                   # Express app, security middleware, MongoDB & static dist/ serving
├── public/                         # Static public assets (logo.png)
├── src/                            # React frontend
│   ├── assets/                     # Official logo & payment assets
│   ├── components/                 # Sidebar (Mobile Money, Loan Apply, Alerts) & SavingsGrowthChart
│   ├── context/                    # Global authenticated state & API orchestration (SaccoContext.jsx)
│   ├── pages/                      # Dashboard, Members, Savings, Loans, Reports, Login, MemberDashboard
│   ├── services/                   # Fetch API client (api.js)
│   ├── utils/                      # PDF statements, Excel workbook export & image resizer (pdfStatements.js)
│   └── App.jsx                     # Routing & role-based layout
├── .github/workflows/              # CI/CD workflows (GitHub Pages & Android APK)
├── capacitor.config.json           # Capacitor configuration
├── render.yaml                     # Render Blueprint for full-stack deployment
├── vite.config.js                  # Vite configuration
└── package.json                    # Root scripts & frontend dependencies
```

---

## 🏃 Running Locally

1. **Install Dependencies:**
   ```bash
   npm install
   npm install --prefix backend
   ```

2. **Configure Backend Environment:**
   Copy `backend/.env.example` to `backend/.env` and set your secrets (never commit `.env` or expose private keys to `src/`):
   ```env
   MONGODB_URI=your_mongodb_connection_string
   PORT=5000
   JWT_SECRET=your_long_random_signing_secret
   ADMIN_PASSWORD=your_admin_password

   # Optional Flutterwave & SMS/WhatsApp providers (backend only)
   FLW_SECRET_KEY=
   FLW_WEBHOOK_HASH=
   AT_API_KEY=
   AT_USERNAME=
   TWILIO_ACCOUNT_SID=
   TWILIO_AUTH_TOKEN=
   TWILIO_PHONE=
   TWILIO_WHATSAPP_FROM=
   ```

3. **(Optional) Point Vite Dev to Local Backend:**
   Create `.env.local` in the repository root:
   ```env
   VITE_API_URL=http://localhost:5000/api
   ```

4. **Launch Frontend & Backend:**
   ```bash
   npm run dev
   ```
   - **Frontend**: `http://localhost:5173`
   - **Backend**: `http://localhost:5000`

---

## 🔌 API Summary

All routes except `/api/health`, `/api/auth/login`, `/api/auth/logout`, and `/api/payments/flutterwave/webhook` require a valid `Authorization: Bearer <token>` header. See [backend/README.md](backend/README.md) for the complete endpoint reference.

---

## 🌐 Deployment & Builds

### Render (Full-Stack App & API)
Configured via [render.yaml](render.yaml):
- **Root Directory**: *(blank / repository root)*
- **Build Command**: `npm install --include=dev && npm install --prefix backend && npm run build`
- **Start Command**: `npm start` *(runs `node backend/server.js`)*
- **Environment Variables**: Set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_PASSWORD`, and optional `FLW_SECRET_KEY` / `FLW_WEBHOOK_HASH` / SMS provider keys in the Render dashboard.

### Production Web Build
```bash
npm run build
```

### Android APK Build
```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```
The debug APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk` (also automated in `.github/workflows/android-apk.yml`).

---

## 📝 License

MIT License

---
*Updated: 2026-12-20*

# J&J Family SACCO — Backend API

Node.js + Express.js REST API and static frontend server for **J&J Family SACCO**, backed by **MongoDB Atlas** via Mongoose.

---

## 🚀 Setup & Installation

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Environment Variables:**
   Copy `.env.example` to `.env` and fill in your server-only secrets (never expose these in frontend code):
   ```env
   MONGODB_URI=your_mongodb_connection_string
   PORT=5000
   JWT_SECRET=your_long_random_signing_secret
   ADMIN_PASSWORD=your_admin_password

   # Optional Flutterwave Mobile Money Uganda keys
   FLW_SECRET_KEY=
   FLW_WEBHOOK_HASH=

   # Optional SMS / WhatsApp providers (Africa's Talking or Twilio)
   AT_API_KEY=
   AT_USERNAME=
   AT_SENDER_ID=
   TWILIO_ACCOUNT_SID=
   TWILIO_AUTH_TOKEN=
   TWILIO_PHONE=
   TWILIO_WHATSAPP_FROM=
   ```

3. **Start the Server:**
   ```bash
   npm start
   ```
   *(Use `npm run dev` during development for `--watch` auto-reload.)*

---

## 🛡️ Security Architecture

- **Signed Sessions (`middleware/auth.js`)**: Issues HMAC-SHA256 signed Bearer tokens (`JWT_SECRET`) verified with `crypto.timingSafeEqual`.
- **Password Hashing**: Uses salted `crypto.scryptSync` (`scrypt:<salt>:<hash>`) with automatic upgrade of legacy plaintext records on login; passwords are never returned on `GET /api/members`.
- **Role-Based Access Control (RBAC)**: Enforces `requireAuth`, `requireAdmin`, and `requireSelfOrAdmin` guards across all routes, scoping member queries to their own records and guarantor requests.
- **Input Sanitization & Rate Limiting (`middleware/security.js`)**: Strips `$` operators, dotted keys, `__proto__`, and null bytes across `req.body`, `req.query`, and `req.params`; sets HTTP security headers (`nosniff`, `DENY`, `Referrer-Policy`); and rate-limits `/api/auth/login` and `/api/payments/flutterwave/initiate`.
- **Webhook Verification**: Verifies Flutterwave `verif-hash` headers in constant time via `crypto.timingSafeEqual`.

---

## 🔌 API Endpoints

### Health & Authentication
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check |
| `POST` | `/api/auth/login` | Public (Rate-limited) | Authenticate Admin or Member and issue signed token |
| `GET` | `/api/auth/me` | Auth | Verify current Bearer token and return user session |
| `POST` | `/api/auth/logout` | Public | Terminate session |
| `POST` | `/api/auth/change-password` | Auth | Update authenticated member's password |

### Members & KYC
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/members` | Auth | Admin: all member profiles; Member: own profile + minimal guarantor directory |
| `POST` | `/api/members` | Admin | Register a new member with generated credentials & optional KYC/shares |
| `PUT` | `/api/members/:id` | Admin | Update whitelisted member account fields |
| `PUT` | `/api/members/:id/kyc` | Self / Admin | Update NIN, passport photo, address, Next-of-Kin (and Admin shares/KYC verification) |
| `DELETE` | `/api/members/:id` | Admin | Remove member and cascade-delete savings/loans |
| `POST` | `/api/members/airtel-money` | Auth | Submit manual Airtel Money deposit/share reference for verification |

### Savings & Shares
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/savings` | Auth | Admin: all entries; Member: own savings & shares |
| `GET` | `/api/savings/member/:memberId` | Self / Admin | Get savings & share entries for a member |
| `POST` | `/api/savings` | Admin | Record verified cash deposit or share purchase (with custom `date` and receipt alert) |
| `PATCH` | `/api/savings/:id/verify` | Admin | Verify a pending mobile money deposit and send receipt notification |
| `GET` | `/api/savings/stats/total` | Auth | Aggregate total verified deposits |

### Loans, Products & Digital Guarantors
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/loans/products` | Auth | List configured loan products (auto-seeds defaults on first run) |
| `POST` | `/api/loans/products` | Admin | Create a loan product (rate, max months, grace period, penalty %, flat fee, guarantors) |
| `PUT` | `/api/loans/products/:id` | Admin | Update loan product configuration |
| `GET` | `/api/loans` | Auth | List loans (auto-applies overdue penalties past grace period) |
| `GET` | `/api/loans/member/:memberId` | Self / Admin | List loans for a member |
| `GET` | `/api/loans/guarantor-requests/:memberId` | Self / Admin | List loans requesting this member as guarantor |
| `POST` | `/api/loans` | Auth | Apply for a loan (`AwaitingGuarantors` if guarantors required) or Admin direct issue |
| `PATCH` | `/api/loans/:id/guarantor-respond` | Auth | Guarantor digitally Accepts or Declines; moves to `Pending` & alerts Admin once all approve |
| `PATCH` | `/api/loans/:id/approve` | Admin | Approve a pending loan |
| `PATCH` | `/api/loans/:id/reject` | Admin | Reject a pending loan |
| `POST` | `/api/loans/:loanId/repayment` | Admin | Record repayment split across **Penalties → Interest → Principal** |

### Flutterwave Mobile Money
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/payments` | Admin | List recent Mobile Money transactions |
| `GET` | `/api/payments/member/:memberId` | Self / Admin | List member Mobile Money transaction history |
| `POST` | `/api/payments/flutterwave/initiate` | Auth (Rate-limited) | Initiate MTN/Airtel Uganda Mobile Money payment (`Savings`, `Shares`, or `LoanRepayment`) |
| `POST` | `/api/payments/flutterwave/verify` | Self / Admin | Verify payment and idempotently credit ledger + send receipt |
| `POST` | `/api/payments/flutterwave/webhook` | Webhook Signature | Flutterwave async payment callback |

### Notifications & AGM Reports
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/notifications/:recipientId` | Self / Admin | Fetch alerts & receipts for member or `'admin'` |
| `PATCH` | `/api/notifications/:id/read` | Self / Admin | Mark a notification read |
| `PATCH` | `/api/notifications/read-all/:recipientId` | Self / Admin | Mark all notifications read |
| `POST` | `/api/notifications/run-reminders` | Admin | Run upcoming installment (3-day), overdue, and monthly savings reminders |
| `GET` | `/api/reports/agm` | Admin | Compute Income Statement, Balance Sheet, Share Register, Loan Portfolio, Arrears & Dividend Preview |
| `POST` | `/api/reports/dividends/distribute` | Admin | Credit computed annual dividends to member savings |

---

## 🌐 Hosting & Static Serving

When `../dist` exists, `server.js` also serves the built Vite/React frontend for all non-`/api` `GET` routes, enabling single-service hosting on Render.

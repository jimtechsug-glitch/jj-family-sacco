import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './routes/auth.js';
import membersRoutes from './routes/members.js';
import savingsRoutes from './routes/savings.js';
import loansRoutes from './routes/loans.js';
import paymentsRoutes from './routes/payments.js';
import notificationsRoutes from './routes/notifications.js';
import reportsRoutes from './routes/reports.js';
import withdrawalsRoutes from './routes/withdrawals.js';
import contingentRoutes from './routes/contingent.js';
import { ensureDefaultLoanProducts } from './services/loanEngine.js';
import { runDueReminders } from './services/notificationService.js';
import { runContingentFundDeductions } from './services/saccoFinance.js';
import { createRateLimiter, sanitizeInputs, securityHeaders } from './middleware/security.js';

dotenv.config();

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/jj-sacco';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '..', 'dist');

const allowedOrigins = [
  'http://localhost:5173',
  'https://jimtechsug-glitch.github.io',
  'https://jandj-family-sacco.onrender.com',
  'https://jandj-family-sacco-ijge.onrender.com',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost'
];

// Security & Middleware
app.use(securityHeaders);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (
      allowedOrigins.includes(origin) ||
      /^https:\/\/jandj-family-sacco(?:-[a-z0-9]+)?\.onrender\.com$/i.test(origin)
    ) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));
app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '5mb' }));
app.use(sanitizeInputs);

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many login attempts. Please wait 15 minutes and try again.'
});
const paymentLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many payment requests. Please wait a moment and try again.'
});

// Connect to MongoDB
mongoose.connect(MONGODB_URI)
  .then(async () => {
    console.log('✅ MongoDB Connected');
    try {
      await ensureDefaultLoanProducts();
      await runContingentFundDeductions();
      await runDueReminders();
    } catch (e) {
      console.error('Startup initialization error:', e.message);
    }
  })
  .catch(err => console.error('❌ MongoDB Connection Error:', err));

// Schedule automated installment, savings reminder & monthly contingent fee sweep every 12 hours
setInterval(() => {
  if (mongoose.connection.readyState === 1) {
    runContingentFundDeductions().catch((err) => console.error('Contingent sweep error:', err.message));
    runDueReminders().catch((err) => console.error('Reminder sweep error:', err.message));
  }
}, 12 * 60 * 60 * 1000);

// Routes
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/members', membersRoutes);
app.use('/api/savings', savingsRoutes);
app.use('/api/loans', loansRoutes);
app.use('/api/withdrawals', withdrawalsRoutes);
app.use('/api/contingent-fund', contingentRoutes);
app.use('/api/payments/flutterwave/initiate', paymentLimiter);
app.use('/api/payments', paymentsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/reports', reportsRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve built React frontend when dist/ exists
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    return next();
  });
}

// Error handling middleware (avoid leaking internal stack traces/secrets in production)
app.use((err, req, res, _next) => {
  console.error('Error:', err.message);
  const status = err.status || 500;
  res.status(status).json({
    error: status < 500 ? err.message : 'Internal server error'
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 SACCO Backend running on http://localhost:${PORT}`);
  console.log('📡 Security headers, RBAC, and input sanitization active');
});

import crypto from 'crypto';
import express from 'express';
import PaymentTransaction from '../models/PaymentTransaction.js';
import Member from '../models/Member.js';
import Savings from '../models/Savings.js';
import Loan from '../models/Loan.js';
import {
  allocateRepaymentWaterfall,
  applyAutomatedPenalties,
  computeLoanSummary
} from '../services/loanEngine.js';
import { dispatchNotification, formatUgandaPhone } from '../services/notificationService.js';
import { getMemberContributionStats } from '../services/saccoFinance.js';
import { isValidObjectId, requireAdmin, requireAuth, requireSelfOrAdmin } from '../middleware/auth.js';

const router = express.Router();
const SHARE_VALUE_UGX = 50000;

const settleTransaction = async (tx) => {
  if (tx.settled) return tx;

  const member = await Member.findById(tx.memberId);
  if (!member) throw new Error('Member not found for settlement');

  if (tx.purpose === 'LoanRepayment' && tx.loanId) {
    const loan = await Loan.findById(tx.loanId);
    if (loan) {
      applyAutomatedPenalties(loan);
      const split = allocateRepaymentWaterfall(loan, tx.amount);
      loan.repayments.push({
        amount: Number(tx.amount),
        penaltyPaid: split.penaltyPaid,
        interestPaid: split.interestPaid,
        principalPaid: split.principalPaid,
        paymentMethod: `Flutterwave (${tx.network})`,
        transactionId: tx.flwRef || tx.txRef
      });
      const summaryAfter = computeLoanSummary(loan);
      if (summaryAfter.remainingBalance <= 0) {
        loan.status = 'Paid';
      }
      await loan.save();

      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber || tx.phoneNumber,
        type: 'RepaymentReceipt',
        title: 'Mobile Money Loan Repayment Receipt',
        message: `Dear ${member.name}, your Flutterwave Mobile Money loan repayment of UGX ${Number(tx.amount).toLocaleString()} (Ref: ${tx.txRef}) succeeded. Applied to Penalty: UGX ${split.penaltyPaid.toLocaleString()}, Interest: UGX ${split.interestPaid.toLocaleString()}, Principal: UGX ${split.principalPaid.toLocaleString()}. Remaining balance: UGX ${summaryAfter.remainingBalance.toLocaleString()}.`,
        dedupeKey: `flw-repay-${tx.txRef}`
      });
    }
  } else {
    const category = tx.purpose === 'Shares' ? 'Shares' : 'Savings';
    const saving = new Savings({
      memberId: member._id,
      amount: Number(tx.amount),
      category,
      paymentMethod: tx.sandboxMode ? `Flutterwave Sandbox (${tx.network})` : `Flutterwave (${tx.network})`,
      transactionId: tx.flwRef || tx.txRef,
      status: 'Verified'
    });
    await saving.save();

    if (category === 'Shares') {
      member.shareCapital = Number(member.shareCapital || 0) + Number(tx.amount);
      member.shares = Math.floor(member.shareCapital / SHARE_VALUE_UGX);
      await member.save();
    }

    const stats = await getMemberContributionStats(member._id);
    const newBalance = stats.netSavings;

    await dispatchNotification({
      recipientId: String(member._id),
      recipientName: member.name,
      recipientPhone: member.phoneNumber || tx.phoneNumber,
      type: 'DepositReceipt',
      title: `Flutterwave ${category} Deposit Receipt`,
      message: `Dear ${member.name}, your Mobile Money ${category.toLowerCase()} deposit of UGX ${Number(tx.amount).toLocaleString()} (Ref: ${tx.txRef}) was confirmed. New total balance: UGX ${newBalance.toLocaleString()}.`,
      dedupeKey: `flw-dep-${tx.txRef}`
    });
  }

  tx.status = 'Successful';
  tx.settled = true;
  tx.completedAt = new Date();
  await tx.save();
  return tx;
};

// GET /api/payments - Admin only: List recent payment transactions
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const txs = await PaymentTransaction.find().sort({ createdAt: -1 }).limit(100);
    res.json(txs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/payments/member/:memberId - Member Mobile Money transaction history
router.get('/member/:memberId', requireAuth, requireSelfOrAdmin('memberId'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.memberId)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const txs = await PaymentTransaction.find({ memberId: req.params.memberId })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json(txs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/payments/flutterwave/initiate - Start Flutterwave Mobile Money Uganda charge
router.post('/flutterwave/initiate', requireAuth, async (req, res) => {
  try {
    const targetMemberId = req.user.role === 'Admin' && req.body.memberId ? req.body.memberId : req.user.id;
    const {
      amount,
      phoneNumber,
      network = 'AIRTEL',
      purpose = 'Savings',
      loanId = null
    } = req.body;

    if (!targetMemberId || !isValidObjectId(targetMemberId) || !amount || Number(amount) <= 0 || !phoneNumber) {
      return res.status(400).json({ error: 'Valid Member ID, positive amount, and phone number are required' });
    }

    const safePurpose = ['Savings', 'Shares', 'LoanRepayment'].includes(purpose) ? purpose : 'Savings';
    const safeNetwork = ['AIRTEL', 'MTN'].includes(String(network).toUpperCase())
      ? String(network).toUpperCase()
      : 'AIRTEL';

    const member = await Member.findById(targetMemberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    if (safePurpose === 'LoanRepayment' && loanId) {
      if (!isValidObjectId(loanId)) {
        return res.status(400).json({ error: 'Invalid loan ID' });
      }
      const targetLoan = await Loan.findById(loanId);
      if (!targetLoan || (req.user.role !== 'Admin' && String(targetLoan.memberId) !== String(targetMemberId))) {
        return res.status(403).json({ error: 'Cannot repay a loan belonging to another member' });
      }
    }

    const txRef = `JJ-FLW-${Date.now()}-${crypto.randomInt(1000, 9999)}`;
    const normalizedPhone = formatUgandaPhone(phoneNumber);
    const flwKey = process.env.FLW_SECRET_KEY;

    let paymentLink = '';
    let flwRef = '';
    let sandboxMode = false;
    let gatewayMessage = '';

    if (flwKey) {
      const chargeRes = await fetch('https://api.flutterwave.com/v3/charges?type=mobile_money_uganda', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${flwKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tx_ref: txRef,
          amount: Number(amount),
          currency: 'UGX',
          network: safeNetwork,
          email: `${member.username}@jjfamilysacco.com`,
          phone_number: normalizedPhone,
          fullname: member.name,
          meta: {
            memberId: String(member._id),
            purpose: safePurpose,
            loanId: loanId ? String(loanId) : ''
          }
        })
      });

      const chargeJson = await chargeRes.json();
      if (!chargeRes.ok || chargeJson.status === 'error') {
        return res.status(400).json({
          error: chargeJson.message || 'Mobile Money charge initiation failed'
        });
      }

      flwRef = chargeJson?.data?.flw_ref || '';
      paymentLink = chargeJson?.meta?.authorization?.redirect || '';
      gatewayMessage = chargeJson?.message || 'Mobile Money prompt sent to your phone. Approve with your PIN, then click Verify Payment.';
    } else {
      sandboxMode = true;
      gatewayMessage = 'Mobile Money sandbox mode is active. Click "Confirm & Verify Payment" to test completion.';
    }

    const tx = new PaymentTransaction({
      memberId: targetMemberId,
      txRef,
      flwRef,
      amount: Number(amount),
      currency: 'UGX',
      phoneNumber: normalizedPhone,
      network: safeNetwork,
      purpose: safePurpose,
      loanId: loanId || undefined,
      status: 'Pending',
      provider: 'Flutterwave',
      paymentLink,
      sandboxMode,
      notes: gatewayMessage
    });

    await tx.save();

    res.status(201).json({
      id: tx._id,
      txRef: tx.txRef,
      flwRef: tx.flwRef,
      amount: tx.amount,
      phoneNumber: tx.phoneNumber,
      network: tx.network,
      purpose: tx.purpose,
      status: tx.status,
      paymentLink: tx.paymentLink,
      sandboxMode: tx.sandboxMode,
      message: gatewayMessage
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/payments/flutterwave/verify - Verify & settle Flutterwave transaction
router.post('/flutterwave/verify', requireAuth, async (req, res) => {
  try {
    const { txRef } = req.body;
    if (!txRef || typeof txRef !== 'string') {
      return res.status(400).json({ error: 'txRef is required' });
    }

    const tx = await PaymentTransaction.findOne({ txRef: txRef.trim() });
    if (!tx) {
      return res.status(404).json({ error: 'Transaction reference not found' });
    }

    if (req.user.role !== 'Admin' && String(tx.memberId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized to verify this transaction' });
    }

    if (tx.settled) {
      return res.json({ status: tx.status, settled: true, transaction: tx });
    }

    const flwKey = process.env.FLW_SECRET_KEY;
    if (flwKey && !tx.sandboxMode) {
      const verifyRes = await fetch(
        `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(tx.txRef)}`,
        {
          headers: { Authorization: `Bearer ${flwKey}` }
        }
      );
      const verifyJson = await verifyRes.json();
      const data = verifyJson?.data;

      if (
        verifyJson?.status === 'success' &&
        data?.status === 'successful' &&
        Number(data?.amount) >= Number(tx.amount) &&
        data?.currency === tx.currency
      ) {
        tx.flwTransactionId = String(data.id || '');
        tx.flwRef = data.flw_ref || tx.flwRef;
        await settleTransaction(tx);
        return res.json({ status: 'Successful', settled: true, transaction: tx });
      }

      if (data?.status === 'failed') {
        tx.status = 'Failed';
        await tx.save();
        return res.status(400).json({ error: 'Payment failed on Mobile Money gateway', status: 'Failed' });
      }

      return res.json({
        status: 'Pending',
        settled: false,
        message: 'Payment is still awaiting PIN confirmation on your phone. Try again shortly.'
      });
    }

    // Sandbox verification when gateway secret is not configured
    tx.flwRef = tx.flwRef || `SBX-${Date.now()}`;
    await settleTransaction(tx);
    res.json({ status: 'Successful', settled: true, sandboxMode: true, transaction: tx });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/payments/flutterwave/webhook - Official Flutterwave webhook receiver
router.post('/flutterwave/webhook', async (req, res) => {
  try {
    const secretHash = process.env.FLW_WEBHOOK_HASH;
    const signature = String(req.headers['verif-hash'] || '');

    if (process.env.FLW_SECRET_KEY && !secretHash) {
      return res.status(401).json({ error: 'Webhook verification secret not configured' });
    }

    if (secretHash) {
      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(secretHash, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
      }
    }

    const payload = req.body;
    const txRef = payload?.data?.tx_ref || payload?.txRef;
    const status = payload?.data?.status || payload?.status;

    if (!txRef || typeof txRef !== 'string') {
      return res.status(200).json({ received: true });
    }

    const tx = await PaymentTransaction.findOne({ txRef });
    if (tx && status === 'successful' && !tx.settled) {
      tx.flwTransactionId = String(payload?.data?.id || '');
      tx.flwRef = payload?.data?.flw_ref || tx.flwRef;
      await settleTransaction(tx);
    } else if (tx && status === 'failed' && !tx.settled) {
      tx.status = 'Failed';
      await tx.save();
    }

    res.status(200).json({ received: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

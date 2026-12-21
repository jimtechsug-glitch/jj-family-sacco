import express from 'express';
import Withdrawal from '../models/Withdrawal.js';
import Member from '../models/Member.js';
import ContingentEntry from '../models/ContingentEntry.js';
import { isValidObjectId, requireAdmin, requireAuth } from '../middleware/auth.js';
import { dispatchNotification } from '../services/notificationService.js';
import {
  getMemberContributionStats,
  runContingentFundDeductions,
  WITHDRAWAL_FEE_RATE
} from '../services/saccoFinance.js';

const router = express.Router();

const serializeWithdrawal = (w) => ({
  id: String(w._id),
  memberId: String(w.memberId),
  grossAmount: w.grossAmount,
  contingentFee: w.contingentFee,
  netAmount: w.netAmount,
  paymentMethod: w.paymentMethod || 'Mobile Money',
  phoneNumber: w.phoneNumber || '',
  reason: w.reason || '',
  status: w.status,
  adminNote: w.adminNote || '',
  requestedAt: (w.requestedAt || new Date()).toISOString().split('T')[0],
  processedAt: w.processedAt ? new Date(w.processedAt).toISOString().split('T')[0] : ''
});

// GET /api/withdrawals - Admin gets all; Member gets own withdrawals
router.get('/', requireAuth, async (req, res) => {
  try {
    const query = req.user.role === 'Admin' ? {} : { memberId: req.user.id };
    const list = await Withdrawal.find(query).sort({ requestedAt: -1 });
    res.json(list.map(serializeWithdrawal));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/withdrawals - Member requests a savings withdrawal (10% deduction goes to Contingent Fund on approval)
router.post('/', requireAuth, async (req, res) => {
  try {
    await runContingentFundDeductions();

    const isAdmin = req.user.role === 'Admin';
    const targetMemberId = isAdmin && req.body.memberId ? req.body.memberId : req.user.id;
    const {
      amount,
      paymentMethod = 'Mobile Money',
      phoneNumber = '',
      reason = ''
    } = req.body;

    const grossAmount = Math.round(Number(amount || 0));
    if (!targetMemberId || !isValidObjectId(targetMemberId) || grossAmount <= 0) {
      return res.status(400).json({ error: 'Valid member ID and positive withdrawal amount required' });
    }

    const member = await Member.findById(targetMemberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const stats = await getMemberContributionStats(targetMemberId);
    const pendingList = await Withdrawal.find({ memberId: targetMemberId, status: 'Pending' });
    const pendingTotal = pendingList.reduce((sum, p) => sum + Number(p.grossAmount || 0), 0);
    const withdrawableBalance = Math.max(0, stats.netSavings - pendingTotal);

    if (grossAmount > withdrawableBalance) {
      return res.status(400).json({
        error: `Insufficient withdrawable savings. Available balance: UGX ${withdrawableBalance.toLocaleString()}`
      });
    }

    const contingentFee = Math.round(grossAmount * WITHDRAWAL_FEE_RATE);
    const netAmount = grossAmount - contingentFee;

    const withdrawal = new Withdrawal({
      memberId: targetMemberId,
      grossAmount,
      contingentFee,
      netAmount,
      paymentMethod: String(paymentMethod || 'Mobile Money'),
      phoneNumber: String(phoneNumber || member.phoneNumber || ''),
      reason: String(reason || ''),
      status: 'Pending'
    });
    await withdrawal.save();

    await dispatchNotification({
      recipientId: 'admin',
      recipientName: 'SACCO Admin',
      type: 'System',
      title: 'Savings Withdrawal Request',
      message: `${member.name} requested to withdraw UGX ${grossAmount.toLocaleString()} (10% Contingent fee: UGX ${contingentFee.toLocaleString()}, Net payout: UGX ${netAmount.toLocaleString()}).`
    });

    await dispatchNotification({
      recipientId: String(member._id),
      recipientName: member.name,
      recipientPhone: member.phoneNumber,
      type: 'System',
      title: 'Withdrawal Request Submitted',
      message: `Your withdrawal request of UGX ${grossAmount.toLocaleString()} has been submitted for admin approval. Upon approval, 10% (UGX ${contingentFee.toLocaleString()}) goes to the Contingent Fund and you receive UGX ${netAmount.toLocaleString()}.`
    });

    res.status(201).json(serializeWithdrawal(withdrawal));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/withdrawals/:id/approve - Admin approves withdrawal & transfers 10% fee to Contingent Fund
router.patch('/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid withdrawal ID' });
    }
    const existing = await Withdrawal.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Withdrawal request not found' });
    }
    if (existing.status !== 'Pending') {
      return res.status(400).json({ error: `Withdrawal is already ${existing.status}` });
    }

    const member = await Member.findById(existing.memberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const stats = await getMemberContributionStats(existing.memberId);
    if (existing.grossAmount > stats.netSavings) {
      return res.status(400).json({
        error: `Cannot approve: member net savings (UGX ${stats.netSavings.toLocaleString()}) is less than requested UGX ${existing.grossAmount.toLocaleString()}`
      });
    }

    const withdrawal = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: 'Pending' },
      {
        status: 'Approved',
        adminNote: String(req.body?.adminNote || 'Approved by Admin'),
        processedAt: new Date()
      },
      { returnDocument: 'after' }
    );
    if (!withdrawal) {
      return res.status(400).json({ error: 'Withdrawal was already processed.' });
    }

    // Transfer 10% deduction to the Contingent Fund account
    if (withdrawal.contingentFee > 0) {
      try {
        const feeEntry = new ContingentEntry({
          type: 'WithdrawalFee',
          direction: 'Credit',
          amount: withdrawal.contingentFee,
          memberId: member._id,
          memberName: member.name,
          withdrawalId: withdrawal._id,
          description: `10% withdrawal deduction from ${member.name}'s UGX ${withdrawal.grossAmount.toLocaleString()} savings withdrawal`,
          dedupeKey: `wf-${withdrawal._id}`,
          date: new Date()
        });
        await feeEntry.save();
      } catch (err) {
        if (err?.code !== 11000) throw err;
      }
    }

    const updatedBalance = Math.max(0, stats.netSavings - withdrawal.grossAmount);
    await dispatchNotification({
      recipientId: String(member._id),
      recipientName: member.name,
      recipientPhone: member.phoneNumber,
      type: 'System',
      title: 'Savings Withdrawal Approved',
      message: `Dear ${member.name}, your withdrawal of UGX ${withdrawal.grossAmount.toLocaleString()} was approved! 10% Contingent Fund fee: UGX ${withdrawal.contingentFee.toLocaleString()}. Net payout: UGX ${withdrawal.netAmount.toLocaleString()}. New savings balance: UGX ${updatedBalance.toLocaleString()}.`
    });

    res.json(serializeWithdrawal(withdrawal));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/withdrawals/:id/reject - Admin rejects withdrawal
router.patch('/:id/reject', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid withdrawal ID' });
    }
    const existing = await Withdrawal.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Withdrawal request not found' });
    }
    if (existing.status !== 'Pending') {
      return res.status(400).json({ error: `Withdrawal is already ${existing.status}` });
    }

    const withdrawal = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: 'Pending' },
      {
        status: 'Rejected',
        adminNote: String(req.body?.adminNote || 'Declined by Admin'),
        processedAt: new Date()
      },
      { returnDocument: 'after' }
    );
    if (!withdrawal) {
      return res.status(400).json({ error: 'Withdrawal was already processed.' });
    }

    const member = await Member.findById(withdrawal.memberId);
    if (member) {
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'System',
        title: 'Savings Withdrawal Rejected',
        message: `Dear ${member.name}, your savings withdrawal request of UGX ${withdrawal.grossAmount.toLocaleString()} was declined${withdrawal.adminNote ? ` (${withdrawal.adminNote})` : ''}.`
      });
    }

    res.json(serializeWithdrawal(withdrawal));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

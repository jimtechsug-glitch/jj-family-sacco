import express from 'express';
import Savings from '../models/Savings.js';
import Member from '../models/Member.js';
import { dispatchNotification } from '../services/notificationService.js';
import { getMemberContributionStats } from '../services/saccoFinance.js';
import { isValidObjectId, requireAdmin, requireAuth, requireSelfOrAdmin } from '../middleware/auth.js';

const router = express.Router();
const SHARE_VALUE_UGX = 50000;

const serializeSaving = (s) => ({
  id: String(s._id),
  memberId: String(s.memberId),
  amount: s.amount,
  category: s.category || 'Savings',
  status: s.status,
  paymentMethod: s.paymentMethod,
  transactionId: s.transactionId,
  date: s.date.toISOString().split('T')[0]
});

const getMemberVerifiedTotal = async (memberId) => {
  const stats = await getMemberContributionStats(memberId);
  return stats.netSavings;
};

// GET /api/savings - Admin gets all; Members get their own savings
router.get('/', requireAuth, async (req, res) => {
  try {
    const query = req.user.role === 'Admin' ? {} : { memberId: req.user.id };
    const savings = await Savings.find(query);
    res.json(savings.map(serializeSaving));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/savings/member/:memberId - Get savings for a specific member
router.get('/member/:memberId', requireAuth, requireSelfOrAdmin('memberId'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.memberId)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const savings = await Savings.find({ memberId: req.params.memberId });
    res.json(savings.map(serializeSaving));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/savings - Add new savings record (Admin only)
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { memberId, amount, date, category = 'Savings', paymentMethod = 'Cash', transactionId = '' } = req.body;

    if (!memberId || !amount || Number(amount) <= 0 || !isValidObjectId(memberId)) {
      return res.status(400).json({ error: 'Valid Member ID and positive amount required' });
    }

    let parsedDate = new Date();
    if (date) {
      if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const [year, month, day] = date.split('-').map(Number);
        parsedDate = new Date(Date.UTC(year, month - 1, day));
        if (
          parsedDate.getUTCFullYear() !== year ||
          parsedDate.getUTCMonth() !== month - 1 ||
          parsedDate.getUTCDate() !== day
        ) {
          return res.status(400).json({ error: 'Invalid date' });
        }
      } else {
        parsedDate = new Date(date);
        if (Number.isNaN(parsedDate.getTime())) {
          return res.status(400).json({ error: 'Invalid date' });
        }
      }
    }

    const member = await Member.findById(memberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const safeCategory = ['Savings', 'Shares', 'Dividend'].includes(category) ? category : 'Savings';

    const newSaving = new Savings({
      memberId,
      amount: Number(amount),
      category: safeCategory,
      paymentMethod: String(paymentMethod || 'Cash'),
      transactionId: String(transactionId || ''),
      status: 'Verified',
      date: parsedDate
    });

    await newSaving.save();

    if (safeCategory === 'Shares') {
      member.shareCapital = Number(member.shareCapital || 0) + Number(amount);
      member.shares = Math.floor(member.shareCapital / SHARE_VALUE_UGX);
      await member.save();
    }

    const newBalance = await getMemberVerifiedTotal(memberId);
    await dispatchNotification({
      recipientId: String(member._id),
      recipientName: member.name,
      recipientPhone: member.phoneNumber,
      type: 'DepositReceipt',
      title: `${safeCategory} Deposit Receipt`,
      message: `Dear ${member.name}, your ${safeCategory.toLowerCase()} deposit of UGX ${Number(amount).toLocaleString()} (${newSaving.paymentMethod}) on ${newSaving.date.toISOString().split('T')[0]} is verified. New total balance: UGX ${newBalance.toLocaleString()}.`
    });

    res.status(201).json(serializeSaving(newSaving));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/savings/stats/total - Get total savings
router.get('/stats/total', requireAuth, async (req, res) => {
  try {
    const result = await Savings.aggregate([
      { $match: { status: 'Verified' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const total = result.length > 0 ? result[0].total : 0;
    res.json({ total });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/savings/:id/verify - Verify a pending saving (Admin only)
router.patch('/:id/verify', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid saving ID' });
    }
    const existing = await Savings.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Saving record not found' });
    }

    const wasPending = existing.status !== 'Verified';
    existing.status = 'Verified';
    await existing.save();

    const member = await Member.findById(existing.memberId);
    if (member && wasPending) {
      if (existing.category === 'Shares') {
        member.shareCapital = Number(member.shareCapital || 0) + Number(existing.amount);
        member.shares = Math.floor(member.shareCapital / SHARE_VALUE_UGX);
        await member.save();
      }
      const newBalance = await getMemberVerifiedTotal(member._id);
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'DepositReceipt',
        title: 'Deposit Approved & Verified',
        message: `Dear ${member.name}, your ${existing.paymentMethod || 'Mobile Money'} deposit of UGX ${Number(existing.amount).toLocaleString()} has been verified. New total balance: UGX ${newBalance.toLocaleString()}.`
      });
    }

    res.json(serializeSaving(existing));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

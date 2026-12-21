import express from 'express';
import ContingentEntry from '../models/ContingentEntry.js';
import Member from '../models/Member.js';
import { isValidObjectId, requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  CONTINGENT_EFFECTIVE_DATE,
  CONTINGENT_MONTHLY_FEE,
  runContingentFundDeductions
} from '../services/saccoFinance.js';
import { dispatchNotification } from '../services/notificationService.js';

const router = express.Router();

const computeContingentSummary = async () => {
  const entries = await ContingentEntry.find().sort({ date: -1, _id: -1 });
  let totalCredits = 0;
  let totalDebits = 0;
  let totalMonthlyContributions = 0;
  let totalWithdrawalFees = 0;

  for (const e of entries) {
    const amt = Number(e.amount || 0);
    if (e.direction === 'Credit') {
      totalCredits += amt;
      if (e.type === 'MonthlyContribution') totalMonthlyContributions += amt;
      if (e.type === 'WithdrawalFee') totalWithdrawalFees += amt;
    } else {
      totalDebits += amt;
    }
  }

  // Compute running balance chronologically
  const chronological = [...entries].reverse();
  let running = 0;
  const statementWithBalance = chronological.map((e) => {
    const amt = Number(e.amount || 0);
    running += e.direction === 'Credit' ? amt : -amt;
    return {
      id: String(e._id),
      type: e.type,
      direction: e.direction,
      amount: amt,
      balanceAfter: running,
      memberId: e.memberId ? String(e.memberId) : null,
      memberName: e.memberName || (e.type === 'AdminWithdrawal' ? 'SACCO Admin' : ''),
      monthKey: e.monthKey || '',
      description: e.description || '',
      date: new Date(e.date).toISOString().split('T')[0]
    };
  }).reverse();

  return {
    balance: Math.max(0, totalCredits - totalDebits),
    totalCredits,
    totalDebits,
    totalMonthlyContributions,
    totalWithdrawalFees,
    monthlyFee: CONTINGENT_MONTHLY_FEE,
    effectiveDate: CONTINGENT_EFFECTIVE_DATE.toISOString().split('T')[0],
    entries: statementWithBalance
  };
};

// GET /api/contingent-fund - All authenticated members and admin can view account & statement
router.get('/', requireAuth, async (req, res) => {
  try {
    await runContingentFundDeductions();
    const summary = await computeContingentSummary();
    res.json(summary);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/contingent-fund/contribute - Record a manual/cash Contingent Fund contribution (Admin only)
router.post('/contribute', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetMemberId = req.body.memberId;
    const { amount = CONTINGENT_MONTHLY_FEE, description = '' } = req.body;

    const amt = Math.round(Number(amount || 0));
    if (amt <= 0) {
      return res.status(400).json({ error: 'Positive amount required' });
    }

    let member = null;
    if (targetMemberId) {
      if (!isValidObjectId(targetMemberId)) {
        return res.status(400).json({ error: 'Invalid member ID' });
      }
      member = await Member.findById(targetMemberId);
      if (!member) {
        return res.status(404).json({ error: 'Member not found' });
      }
    }

    const entry = new ContingentEntry({
      type: 'ManualCredit',
      direction: 'Credit',
      amount: amt,
      memberId: member ? member._id : undefined,
      memberName: member ? member.name : 'SACCO Admin',
      description: String(description || (member ? `Manual Contingent Fund contribution by ${member.name}` : 'Manual Contingent Fund deposit')),
      date: new Date()
    });
    await entry.save();

    if (member) {
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'DepositReceipt',
        title: 'Contingent Fund Contribution Recorded',
        message: `Thank you ${member.name}, your Contingent Fund contribution of UGX ${amt.toLocaleString()} has been recorded.`
      });
    }

    const summary = await computeContingentSummary();
    res.status(201).json(summary);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/contingent-fund/withdraw - ONLY Admin can withdraw funds from the Contingent Fund account
router.post('/withdraw', requireAuth, requireAdmin, async (req, res) => {
  try {
    await runContingentFundDeductions();
    const { amount, description = '' } = req.body;
    const amt = Math.round(Number(amount || 0));

    if (amt <= 0 || !String(description || '').trim()) {
      return res.status(400).json({ error: 'Positive withdrawal amount and purpose description are required' });
    }

    const current = await computeContingentSummary();
    if (amt > current.balance) {
      return res.status(400).json({
        error: `Insufficient Contingent Fund balance. Available: UGX ${current.balance.toLocaleString()}`
      });
    }

    const debit = new ContingentEntry({
      type: 'AdminWithdrawal',
      direction: 'Debit',
      amount: amt,
      memberName: 'SACCO Admin',
      description: String(description).trim(),
      date: new Date()
    });
    await debit.save();

    const updated = await computeContingentSummary();
    res.status(201).json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/contingent-fund/run-deductions - Admin trigger to run monthly UGX 5,000 sweep (enforces >= 2027-02-01)
router.post('/run-deductions', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await runContingentFundDeductions(new Date());
    const effective = new Date() >= CONTINGENT_EFFECTIVE_DATE;
    const summary = await computeContingentSummary();
    res.json({
      ...result,
      effective,
      message: effective
        ? `Processed ${result.deductedCount} monthly deduction(s) totaling UGX ${result.totalDeducted.toLocaleString()}.`
        : `Auto-deductions start on ${CONTINGENT_EFFECTIVE_DATE.toISOString().split('T')[0]} (1st Feb, 2027). No deductions applied yet.`,
      summary
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

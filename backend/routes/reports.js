import express from 'express';
import Member from '../models/Member.js';
import Savings from '../models/Savings.js';
import Loan from '../models/Loan.js';
import Withdrawal from '../models/Withdrawal.js';
import ContingentEntry from '../models/ContingentEntry.js';
import { applyAutomatedPenalties, serializeLoan } from '../services/loanEngine.js';
import { dispatchNotification } from '../services/notificationService.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();
const SHARE_VALUE_UGX = 50000;

const inYear = (dateVal, year) => {
  if (!year || year === 'all') return true;
  const d = new Date(dateVal);
  return d.getUTCFullYear() === Number(year);
};

// GET /api/reports/agm?year=2026 - Admin only: AGM financial reports & dividend preview
router.get('/agm', requireAuth, requireAdmin, async (req, res) => {
  try {
    const yearParam = req.query.year || String(new Date().getUTCFullYear());
    const payoutRatio = Math.min(100, Math.max(0, Number(req.query.payoutRatio ?? 70)));

    const [members, savings, loans, approvedWithdrawals, contingentEntries] = await Promise.all([
      Member.find(),
      Savings.find(),
      Loan.find(),
      Withdrawal.find({ status: 'Approved' }),
      ContingentEntry.find()
    ]);

    for (const loan of loans) {
      if (applyAutomatedPenalties(loan)) {
        await loan.save();
      }
    }

    const memberMap = new Map(members.map((m) => [String(m._id), m]));

    let interestCollected = 0;
    let penaltiesCollected = 0;
    let principalRecovered = 0;

    for (const loan of loans) {
      for (const r of (loan.repayments || [])) {
        if (!inYear(r.date || loan.date, yearParam)) continue;
        const amt = Number(r.amount || 0);
        if (r.penaltyPaid || r.interestPaid || r.principalPaid) {
          penaltiesCollected += Number(r.penaltyPaid || 0);
          interestCollected += Number(r.interestPaid || 0);
          principalRecovered += Number(r.principalPaid || 0);
        } else {
          const rateShare = (loan.interestRate || 0) / (100 + (loan.interestRate || 0));
          const estInt = Math.round(amt * rateShare);
          interestCollected += estInt;
          principalRecovered += Math.max(0, amt - estInt);
        }
      }
    }

    const dividendsDistributed = savings
      .filter((s) => s.status === 'Verified' && s.category === 'Dividend' && inYear(s.date, yearParam))
      .reduce((sum, s) => sum + Number(s.amount || 0), 0);

    const totalOperatingIncome = interestCollected + penaltiesCollected;
    const netSurplus = Math.max(0, totalOperatingIncome - dividendsDistributed);

    const verifiedDeposits = savings.filter((s) => s.status === 'Verified');
    const totalApprovedWithdrawalsGross = approvedWithdrawals.reduce((sum, w) => sum + Number(w.grossAmount || 0), 0);
    const totalContingentMonthlyDeducted = contingentEntries
      .filter((c) => c.type === 'MonthlyContribution' && c.direction === 'Credit')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalSavingsLiability = Math.max(
      0,
      verifiedDeposits
        .filter((s) => (s.category || 'Savings') !== 'Shares')
        .reduce((sum, s) => sum + Number(s.amount || 0), 0) -
        totalApprovedWithdrawalsGross -
        totalContingentMonthlyDeducted
    );

    let totalShareCapital = 0;
    for (const m of members) {
      totalShareCapital += Number(m.shareCapital || (m.shares || 0) * SHARE_VALUE_UGX);
    }

    let totalLoansIssued = 0;
    let totalLoanRepayments = 0;
    let loansPrincipalReceivable = 0;
    let accruedInterestReceivable = 0;
    let accruedPenaltiesReceivable = 0;

    const loanPortfolio = [];
    const arrearsReport = [];

    for (const loan of loans) {
      const serialized = serializeLoan(loan);
      const memberName = memberMap.get(String(loan.memberId))?.name || 'Unknown';
      const memberPhone = memberMap.get(String(loan.memberId))?.phoneNumber || '';

      if (['Active', 'Paid'].includes(loan.status)) {
        totalLoansIssued += Number(loan.principal || 0);
        totalLoanRepayments += Number(serialized.amountPaid || 0);
      }

      if (loan.status === 'Active') {
        loansPrincipalReceivable += serialized.remainingPrincipal;
        accruedInterestReceivable += serialized.remainingInterest;
        accruedPenaltiesReceivable += serialized.remainingPenalty;
      }

      if (inYear(loan.date, yearParam) || loan.status === 'Active') {
        loanPortfolio.push({
          ...serialized,
          memberName,
          memberPhone
        });
      }

      if (loan.status === 'Active' && (serialized.daysOverdue > 0 || serialized.totalPenalties > 0)) {
        arrearsReport.push({
          id: serialized.id,
          memberId: serialized.memberId,
          memberName,
          memberPhone,
          productName: serialized.productName,
          dateIssued: serialized.dateIssued,
          nextDueDate: serialized.nextDueDate,
          daysOverdue: serialized.daysOverdue,
          remainingPrincipal: serialized.remainingPrincipal,
          remainingInterest: serialized.remainingInterest,
          remainingPenalty: serialized.remainingPenalty,
          remainingBalance: serialized.remainingBalance,
          guarantors: serialized.guarantors.map((g) => g.name).join(', ')
        });
      }
    }

    const totalAllVerifiedInflows = verifiedDeposits.reduce((sum, s) => sum + Number(s.amount || 0), 0);
    const totalWithdrawnNetPayout = approvedWithdrawals.reduce((sum, w) => sum + Number(w.netAmount || 0), 0);
    const totalContingentManualCredits = contingentEntries
      .filter((c) => c.type === 'ManualCredit' && c.direction === 'Credit')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalContingentCredits = contingentEntries
      .filter((c) => c.direction === 'Credit')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalContingentAdminDebits = contingentEntries
      .filter((c) => c.direction === 'Debit')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const contingentFundBalance = Math.max(0, totalContingentCredits - totalContingentAdminDebits);

    const cashAtHand =
      totalAllVerifiedInflows +
      totalLoanRepayments +
      totalContingentManualCredits -
      totalLoansIssued -
      totalWithdrawnNetPayout -
      totalContingentAdminDebits;
    const totalAssets = cashAtHand + loansPrincipalReceivable + accruedInterestReceivable + accruedPenaltiesReceivable;

    const shareRegister = members
      .filter((m) => m.role !== 'Admin' && (m.membershipStatus || 'Approved') === 'Approved')
      .map((m) => {
        const grossMemberSavings = verifiedDeposits
          .filter((s) => String(s.memberId) === String(m._id) && (s.category || 'Savings') !== 'Shares')
          .reduce((sum, s) => sum + Number(s.amount || 0), 0);
        const memberWithdrawals = approvedWithdrawals
          .filter((w) => String(w.memberId) === String(m._id))
          .reduce((sum, w) => sum + Number(w.grossAmount || 0), 0);
        const memberContingent = contingentEntries
          .filter((c) => String(c.memberId) === String(m._id) && c.type === 'MonthlyContribution' && c.direction === 'Credit')
          .reduce((sum, c) => sum + Number(c.amount || 0), 0);
        const memberVerifiedSavings = Math.max(0, grossMemberSavings - memberWithdrawals - memberContingent);
        const memberShareCap = Number(m.shareCapital || (m.shares || 0) * SHARE_VALUE_UGX);
        const memberShares = Number(m.shares || Math.floor(memberShareCap / SHARE_VALUE_UGX));
        return {
          memberId: m._id,
          name: m.name,
          phoneNumber: m.phoneNumber || '',
          nationalId: m.nationalId || '',
          kycStatus: m.kycStatus || 'Incomplete',
          joinedAt: (m.joinedDate || new Date()).toISOString().split('T')[0],
          shares: memberShares,
          shareCapital: memberShareCap,
          savingsBalance: memberVerifiedSavings
        };
      });

    const totalSharesCount = shareRegister.reduce((sum, r) => sum + r.shares, 0);
    const totalSavingsForWeight = shareRegister.reduce((sum, r) => sum + r.savingsBalance, 0);
    const distributableSurplus = Math.round(netSurplus * (payoutRatio / 100));

    const dividendSchedule = shareRegister.map((r) => {
      const shareRatio = totalSharesCount > 0
        ? r.shares / totalSharesCount
        : (totalSavingsForWeight > 0 ? r.savingsBalance / totalSavingsForWeight : 0);
      const dividendAmount = Math.round(distributableSurplus * shareRatio);
      return {
        ...r,
        ownershipPercent: Number((shareRatio * 100).toFixed(2)),
        dividendAmount
      };
    });

    res.json({
      year: yearParam,
      incomeStatement: {
        interestCollected,
        penaltiesCollected,
        totalOperatingIncome,
        principalRecovered,
        dividendsDistributed,
        netSurplus
      },
      balanceSheet: {
        assets: {
          cashAtHand,
          loansPrincipalReceivable,
          accruedInterestReceivable,
          accruedPenaltiesReceivable,
          totalAssets
        },
        liabilitiesAndEquity: {
          memberSavingsDeposits: totalSavingsLiability,
          memberShareCapital: totalShareCapital,
          contingentFundBalance,
          retainedAndCurrentSurplus: netSurplus,
          totalLiabilitiesAndEquity: totalSavingsLiability + totalShareCapital + contingentFundBalance + netSurplus
        }
      },
      shareRegister: dividendSchedule,
      loanPortfolio,
      arrearsReport,
      dividendSummary: {
        year: yearParam,
        netSurplus,
        payoutRatio,
        distributableSurplus,
        retainedSurplus: Math.max(0, netSurplus - distributableSurplus),
        basis: totalSharesCount > 0 ? 'Shares Held' : 'Verified Savings Weight (No shares recorded yet)'
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/reports/dividends/distribute - Admin only: Post computed annual dividends to member savings
router.post('/dividends/distribute', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { year, distributions = [] } = req.body;
    if (!year || !Array.isArray(distributions) || distributions.length === 0) {
      return res.status(400).json({ error: 'Year and non-empty distributions required' });
    }

    let creditedCount = 0;
    let totalCredited = 0;

    for (const item of distributions) {
      const amount = Math.round(Number(item.dividendAmount || 0));
      if (!item.memberId || amount <= 0) continue;

      const member = await Member.findById(item.memberId);
      if (!member) continue;

      const saving = new Savings({
        memberId: member._id,
        amount,
        category: 'Dividend',
        paymentMethod: `AGM Dividend ${year}`,
        transactionId: `DIV-${year}-${member._id.toString().slice(-4)}`,
        status: 'Verified'
      });
      await saving.save();

      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'DepositReceipt',
        title: `${year} Annual Dividend Credited`,
        message: `Dear ${member.name}, your FY ${year} SACCO dividend of UGX ${amount.toLocaleString()} has been credited to your verified savings.`
      });

      creditedCount++;
      totalCredited += amount;
    }

    res.json({
      creditedCount,
      totalCredited,
      message: `Credited UGX ${totalCredited.toLocaleString()} across ${creditedCount} member(s).`
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

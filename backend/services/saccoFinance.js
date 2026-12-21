import ContingentEntry from '../models/ContingentEntry.js';
import Member from '../models/Member.js';
import Savings from '../models/Savings.js';
import Withdrawal from '../models/Withdrawal.js';
import { dispatchNotification } from './notificationService.js';

export const CONTINGENT_MONTHLY_FEE = 5000;
export const CONTINGENT_EFFECTIVE_DATE = new Date('2027-02-01T00:00:00.000Z');
export const WITHDRAWAL_FEE_RATE = 0.10;
export const MIN_BORROWER_SAVINGS = 200000;
export const MIN_BORROWER_CONTRIBUTION_MONTHS = 3;
export const MIN_GUARANTOR_COUNT = 2;
export const MIN_GUARANTOR_SAVINGS = 150000;

export const getMemberContributionStats = async (memberId) => {
  const [savingsDocs, approvedWithdrawals, contingentDeductions] = await Promise.all([
    Savings.find({ memberId, status: 'Verified' }),
    Withdrawal.find({ memberId, status: 'Approved' }),
    ContingentEntry.find({ memberId, type: 'MonthlyContribution', direction: 'Credit' })
  ]);

  const grossSavings = savingsDocs
    .filter((s) => (s.category || 'Savings') !== 'Shares')
    .reduce((sum, s) => sum + Number(s.amount || 0), 0);

  const totalWithdrawn = approvedWithdrawals.reduce(
    (sum, w) => sum + Number(w.grossAmount || 0),
    0
  );

  const totalContingentDeducted = contingentDeductions.reduce(
    (sum, c) => sum + Number(c.amount || 0),
    0
  );

  const netSavings = Math.max(0, grossSavings - totalWithdrawn - totalContingentDeducted);

  const contributionMonthsSet = new Set(
    savingsDocs
      .filter((s) => (s.category || 'Savings') !== 'Shares' && (s.category || 'Savings') !== 'Dividend')
      .map((s) => new Date(s.date).toISOString().slice(0, 7))
  );

  return {
    grossSavings,
    totalWithdrawn,
    totalContingentDeducted,
    netSavings,
    contributionMonthsCount: contributionMonthsSet.size
  };
};

export const buildMemberSavingsBalanceMap = async () => {
  const [savingsDocs, approvedWithdrawals, contingentDeductions] = await Promise.all([
    Savings.find({ status: 'Verified' }),
    Withdrawal.find({ status: 'Approved' }),
    ContingentEntry.find({ type: 'MonthlyContribution', direction: 'Credit' })
  ]);

  const map = new Map();
  const ensure = (id) => {
    const k = String(id);
    if (!map.has(k)) {
      map.set(k, {
        grossSavings: 0,
        totalWithdrawn: 0,
        totalContingentDeducted: 0,
        netSavings: 0,
        months: new Set()
      });
    }
    return map.get(k);
  };

  for (const s of savingsDocs) {
    if ((s.category || 'Savings') === 'Shares') continue;
    const entry = ensure(s.memberId);
    entry.grossSavings += Number(s.amount || 0);
    if ((s.category || 'Savings') !== 'Dividend') {
      entry.months.add(new Date(s.date).toISOString().slice(0, 7));
    }
  }

  for (const w of approvedWithdrawals) {
    const entry = ensure(w.memberId);
    entry.totalWithdrawn += Number(w.grossAmount || 0);
  }

  for (const c of contingentDeductions) {
    if (!c.memberId) continue;
    const entry = ensure(c.memberId);
    entry.totalContingentDeducted += Number(c.amount || 0);
  }

  for (const entry of map.values()) {
    entry.netSavings = Math.max(0, entry.grossSavings - entry.totalWithdrawn - entry.totalContingentDeducted);
  }

  return map;
};

const monthRangeInclusive = (startDate, endDate) => {
  const months = [];
  let y = startDate.getUTCFullYear();
  let m = startDate.getUTCMonth();
  const endY = endDate.getUTCFullYear();
  const endM = endDate.getUTCMonth();

  while (y < endY || (y === endY && m <= endM)) {
    months.push(`${y}-${String(m + 1).padStart(2, '0')}`);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return months;
};

let activeContingentSweep = null;

/**
 * Auto-deducts UGX 5,000/month per member to the Contingent Fund effective 1st Feb 2027.
 * Safe to call repeatedly: in-process lock + unique dedupeKey prevent duplicate monthly charges.
 */
export const runContingentFundDeductions = async (asOfDate = new Date()) => {
  const now = new Date(asOfDate);
  if (now < CONTINGENT_EFFECTIVE_DATE) {
    return { deductedCount: 0, totalDeducted: 0 };
  }

  if (activeContingentSweep) {
    return activeContingentSweep;
  }

  activeContingentSweep = (async () => {
    const [members, existingEntries, balanceMap] = await Promise.all([
      Member.find(),
      ContingentEntry.find({ type: 'MonthlyContribution' }),
      buildMemberSavingsBalanceMap()
    ]);

    const existingKeys = new Set(existingEntries.map((e) => e.dedupeKey).filter(Boolean));
    let deductedCount = 0;
    let totalDeducted = 0;

    for (const member of members) {
      if (member.role === 'Admin') continue;
      if ((member.membershipStatus || 'Approved') !== 'Approved') continue;
      const memberId = String(member._id);
      const joined = member.joinedDate ? new Date(member.joinedDate) : CONTINGENT_EFFECTIVE_DATE;
      const startMonthDate = joined > CONTINGENT_EFFECTIVE_DATE ? joined : CONTINGENT_EFFECTIVE_DATE;
      const startMonthStart = new Date(Date.UTC(startMonthDate.getUTCFullYear(), startMonthDate.getUTCMonth(), 1));
      const monthsDue = monthRangeInclusive(startMonthStart, now);

      const balInfo = balanceMap.get(memberId) || { netSavings: 0 };
      let availableBalance = balInfo.netSavings;

      for (const monthKey of monthsDue) {
        const dedupeKey = `cf-${memberId}-${monthKey}`;
        if (existingKeys.has(dedupeKey)) continue;
        if (availableBalance < CONTINGENT_MONTHLY_FEE) break;

        try {
          const entry = new ContingentEntry({
            type: 'MonthlyContribution',
            direction: 'Credit',
            amount: CONTINGENT_MONTHLY_FEE,
            memberId: member._id,
            memberName: member.name,
            monthKey,
            description: `Monthly Contingent Fund contribution (${monthKey}) auto-deducted from savings`,
            dedupeKey,
            date: now
          });
          await entry.save();
        } catch (err) {
          if (err?.code === 11000) {
            existingKeys.add(dedupeKey);
            continue;
          }
          throw err;
        }

        existingKeys.add(dedupeKey);
        availableBalance -= CONTINGENT_MONTHLY_FEE;
        deductedCount += 1;
        totalDeducted += CONTINGENT_MONTHLY_FEE;

        await dispatchNotification({
          recipientId: memberId,
          recipientName: member.name,
          recipientPhone: member.phoneNumber,
          type: 'System',
          title: `Contingent Fund Monthly Deduction (${monthKey})`,
          message: `UGX ${CONTINGENT_MONTHLY_FEE.toLocaleString()} has been auto-deducted from your savings to the Contingent Fund for ${monthKey}. Remaining net savings: UGX ${availableBalance.toLocaleString()}.`,
          dedupeKey: `notif-${dedupeKey}`
        });
      }
    }

    return { deductedCount, totalDeducted };
  })().finally(() => {
    activeContingentSweep = null;
  });

  return activeContingentSweep;
};

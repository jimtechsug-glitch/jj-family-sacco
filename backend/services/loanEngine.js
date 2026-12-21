import LoanProduct from '../models/LoanProduct.js';

const DEFAULT_PRODUCTS = [
  {
    name: 'Normal Development Loan',
    interestRate: 10,
    maxMonths: 12,
    gracePeriodDays: 7,
    penaltyRatePercent: 5,
    penaltyFlatFee: 0,
    requiredGuarantors: 2,
    description: 'Standard SACCO loan with 7-day grace period and 5% late installment fee.',
    isDefault: true
  },
  {
    name: 'Emergency Loan',
    interestRate: 12,
    maxMonths: 6,
    gracePeriodDays: 5,
    penaltyRatePercent: 5,
    penaltyFlatFee: 5000,
    requiredGuarantors: 2,
    description: 'Fast-approval loan requiring 2 guarantors with 5-day grace period.',
    isDefault: false
  },
  {
    name: 'School Fees Loan',
    interestRate: 8,
    maxMonths: 9,
    gracePeriodDays: 10,
    penaltyRatePercent: 3,
    penaltyFlatFee: 0,
    requiredGuarantors: 2,
    description: 'Education support loan at 8% interest with 10-day grace period.',
    isDefault: false
  }
];

export const ensureDefaultLoanProducts = async () => {
  const count = await LoanProduct.countDocuments();
  if (count === 0) {
    await LoanProduct.insertMany(DEFAULT_PRODUCTS);
  }
};

export const addMonths = (dateInput, months) => {
  const d = new Date(dateInput);
  const targetMonth = d.getUTCMonth() + months;
  const copy = new Date(d.getTime());
  copy.setUTCMonth(targetMonth);
  return copy;
};

export const computeLoanSummary = (loan, asOfDate = new Date()) => {
  const principal = Number(loan.principal || 0);
  const interestRate = Number(loan.interestRate || 0);
  const repaymentMonths = Math.max(1, Number(loan.repaymentMonths || 1));
  const gracePeriodDays = Number(loan.gracePeriodDays ?? 7);

  const totalInterest = Math.round(principal * (interestRate / 100));
  const totalPenalties = (loan.penalties || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);

  let penaltyPaid = 0;
  let interestPaid = 0;
  let principalPaid = 0;
  let amountPaid = 0;

  for (const r of (loan.repayments || [])) {
    const amt = Number(r.amount || 0);
    amountPaid += amt;
    if (
      r.penaltyPaid !== undefined ||
      r.interestPaid !== undefined ||
      r.principalPaid !== undefined
    ) {
      const hasSplit = (Number(r.penaltyPaid || 0) + Number(r.interestPaid || 0) + Number(r.principalPaid || 0)) > 0;
      if (hasSplit) {
        penaltyPaid += Number(r.penaltyPaid || 0);
        interestPaid += Number(r.interestPaid || 0);
        principalPaid += Number(r.principalPaid || 0);
        continue;
      }
    }
    // Legacy repayment without split: allocate interest -> principal
    const intAlloc = Math.min(amt, Math.max(0, totalInterest - interestPaid));
    const prinAlloc = Math.max(0, amt - intAlloc);
    interestPaid += intAlloc;
    principalPaid += prinAlloc;
  }

  const remainingPenalty = Math.max(0, totalPenalties - penaltyPaid);
  const remainingInterest = Math.max(0, totalInterest - interestPaid);
  const remainingPrincipal = Math.max(0, principal - principalPaid);
  const remainingBalance = Math.max(0, remainingPenalty + remainingInterest + remainingPrincipal);
  const totalDue = principal + totalInterest + totalPenalties;

  const baseInstallment = (principal + totalInterest) / repaymentMonths;
  const paidTowardsSchedule = interestPaid + principalPaid;

  let nextInstallmentNumber = repaymentMonths;
  for (let i = 1; i <= repaymentMonths; i++) {
    if (paidTowardsSchedule + 1 < i * baseInstallment) {
      nextInstallmentNumber = i;
      break;
    }
  }

  const nextDueDateObj = addMonths(loan.date || new Date(), nextInstallmentNumber);
  const graceCutoffObj = new Date(nextDueDateObj.getTime() + gracePeriodDays * 86400000);
  const msPerDay = 86400000;
  const daysOverdue = loan.status === 'Active' && remainingBalance > 0 && asOfDate > nextDueDateObj
    ? Math.floor((asOfDate.getTime() - nextDueDateObj.getTime()) / msPerDay)
    : 0;
  const isPastGrace = loan.status === 'Active' && remainingBalance > 0 && asOfDate > graceCutoffObj;

  return {
    totalInterest,
    totalPenalties,
    totalDue,
    amountPaid,
    penaltyPaid,
    interestPaid,
    principalPaid,
    remainingPenalty,
    remainingInterest,
    remainingPrincipal,
    remainingBalance,
    installmentAmount: Math.round(baseInstallment),
    nextInstallmentNumber,
    nextDueDate: nextDueDateObj.toISOString().split('T')[0],
    daysOverdue,
    isOverdue: daysOverdue > 0,
    isPastGrace
  };
};

export const applyAutomatedPenalties = (loan, asOfDate = new Date()) => {
  if (loan.status !== 'Active') return false;

  const principal = Number(loan.principal || 0);
  const interestRate = Number(loan.interestRate || 0);
  const repaymentMonths = Math.max(1, Number(loan.repaymentMonths || 1));
  const gracePeriodDays = Number(loan.gracePeriodDays ?? 7);
  const penaltyRatePercent = Number(loan.penaltyRatePercent ?? 5);
  const penaltyFlatFee = Number(loan.penaltyFlatFee ?? 0);

  if (penaltyRatePercent <= 0 && penaltyFlatFee <= 0) return false;

  const summary = computeLoanSummary(loan, asOfDate);
  if (summary.remainingPrincipal + summary.remainingInterest <= 0) return false;

  const totalScheduled = principal + summary.totalInterest;
  const installmentAmount = totalScheduled / repaymentMonths;
  const paidTowardsSchedule = summary.interestPaid + summary.principalPaid;
  const existingPenalizedInstallments = new Set(
    (loan.penalties || []).map((p) => Number(p.installmentNumber))
  );

  let changed = false;
  for (let i = 1; i <= repaymentMonths; i++) {
    if (existingPenalizedInstallments.has(i)) continue;
    const due = addMonths(loan.date || new Date(), i);
    const graceCutoff = new Date(due.getTime() + gracePeriodDays * 86400000);
    if (asOfDate > graceCutoff && paidTowardsSchedule + 1 < i * installmentAmount) {
      const fee = Math.round(penaltyFlatFee + (installmentAmount * (penaltyRatePercent / 100)));
      if (fee > 0) {
        loan.penalties.push({
          amount: fee,
          reason: `Late installment #${i} (past ${gracePeriodDays}-day grace period)`,
          installmentNumber: i,
          appliedAt: graceCutoff
        });
        changed = true;
      }
    }
  }

  return changed;
};

// Waterfall allocation: Penalties -> Interest -> Principal
export const allocateRepaymentWaterfall = (loan, rawAmount) => {
  const paymentAmount = Math.max(0, Number(rawAmount || 0));
  const summary = computeLoanSummary(loan);

  let remainingToAllocate = paymentAmount;
  const penaltyPaid = Math.min(remainingToAllocate, summary.remainingPenalty);
  remainingToAllocate -= penaltyPaid;

  const interestPaid = Math.min(remainingToAllocate, summary.remainingInterest);
  remainingToAllocate -= interestPaid;

  const principalPaid = Math.min(remainingToAllocate, summary.remainingPrincipal);
  const newRemainingBalance = Math.max(
    0,
    (summary.remainingPenalty - penaltyPaid) +
    (summary.remainingInterest - interestPaid) +
    (summary.remainingPrincipal - principalPaid)
  );

  return {
    penaltyPaid: Math.round(penaltyPaid),
    interestPaid: Math.round(interestPaid),
    principalPaid: Math.round(principalPaid),
    newRemainingBalance: Math.round(newRemainingBalance)
  };
};

export const serializeLoan = (loan) => {
  const summary = computeLoanSummary(loan);
  return {
    id: loan._id,
    memberId: loan.memberId,
    productId: loan.productId || null,
    productName: loan.productName || 'Standard Loan',
    principal: loan.principal,
    interestRate: loan.interestRate,
    repaymentMonths: loan.repaymentMonths,
    gracePeriodDays: loan.gracePeriodDays ?? 7,
    penaltyRatePercent: loan.penaltyRatePercent ?? 5,
    penaltyFlatFee: loan.penaltyFlatFee ?? 0,
    requiredGuarantors: loan.requiredGuarantors ?? 0,
    guarantors: (loan.guarantors || []).map((g) => ({
      memberId: g.memberId,
      name: g.name,
      status: g.status,
      note: g.note || '',
      respondedAt: g.respondedAt || null
    })),
    status: loan.status,
    reason: loan.reason || '',
    dateIssued: (loan.date || new Date()).toISOString().split('T')[0],
    penalties: (loan.penalties || []).map((p) => ({
      id: p._id,
      amount: p.amount,
      reason: p.reason,
      installmentNumber: p.installmentNumber,
      appliedAt: p.appliedAt ? new Date(p.appliedAt).toISOString().split('T')[0] : ''
    })),
    repayments: (loan.repayments || []).map((r) => ({
      id: r._id,
      amount: r.amount,
      penaltyPaid: r.penaltyPaid || 0,
      interestPaid: r.interestPaid || 0,
      principalPaid: r.principalPaid || 0,
      paymentMethod: r.paymentMethod || 'Cash',
      transactionId: r.transactionId || '',
      date: r.date ? new Date(r.date).toISOString().split('T')[0] : ''
    })),
    ...summary
  };
};

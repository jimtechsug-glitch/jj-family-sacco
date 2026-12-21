import express from 'express';
import Loan from '../models/Loan.js';
import LoanProduct from '../models/LoanProduct.js';
import Member from '../models/Member.js';
import {
  allocateRepaymentWaterfall,
  applyAutomatedPenalties,
  computeLoanSummary,
  ensureDefaultLoanProducts,
  serializeLoan
} from '../services/loanEngine.js';
import { dispatchNotification } from '../services/notificationService.js';
import {
  buildMemberSavingsBalanceMap,
  getMemberContributionStats,
  MIN_BORROWER_CONTRIBUTION_MONTHS,
  MIN_BORROWER_SAVINGS,
  MIN_GUARANTOR_COUNT,
  MIN_GUARANTOR_SAVINGS
} from '../services/saccoFinance.js';
import { isValidObjectId, requireAdmin, requireAuth, requireSelfOrAdmin } from '../middleware/auth.js';

const router = express.Router();

// ==================== LOAN PRODUCTS ====================

// GET /api/loans/products - List configured loan products
router.get('/products', requireAuth, async (req, res) => {
  try {
    await ensureDefaultLoanProducts();
    const products = await LoanProduct.find().sort({ isDefault: -1, name: 1 });
    res.json(products.map((p) => ({
      id: p._id,
      name: p.name,
      interestRate: p.interestRate,
      maxMonths: p.maxMonths,
      gracePeriodDays: p.gracePeriodDays,
      penaltyRatePercent: p.penaltyRatePercent,
      penaltyFlatFee: p.penaltyFlatFee,
      requiredGuarantors: p.requiredGuarantors,
      description: p.description,
      isDefault: p.isDefault
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/loans/products - Create loan product (Admin only)
router.post('/products', requireAuth, requireAdmin, async (req, res) => {
  try {
    const {
      name,
      interestRate = 10,
      maxMonths = 12,
      gracePeriodDays = 7,
      penaltyRatePercent = 5,
      penaltyFlatFee = 0,
      requiredGuarantors = 2,
      description = ''
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Product name is required' });
    }

    const product = new LoanProduct({
      name: String(name).trim(),
      interestRate: Math.max(0, Number(interestRate)),
      maxMonths: Math.max(1, Number(maxMonths)),
      gracePeriodDays: Math.max(0, Number(gracePeriodDays)),
      penaltyRatePercent: Math.max(0, Number(penaltyRatePercent)),
      penaltyFlatFee: Math.max(0, Number(penaltyFlatFee)),
      requiredGuarantors: Math.max(0, Number(requiredGuarantors)),
      description: String(description || '')
    });
    await product.save();
    res.status(201).json({
      id: product._id,
      name: product.name,
      interestRate: product.interestRate,
      maxMonths: product.maxMonths,
      gracePeriodDays: product.gracePeriodDays,
      penaltyRatePercent: product.penaltyRatePercent,
      penaltyFlatFee: product.penaltyFlatFee,
      requiredGuarantors: product.requiredGuarantors,
      description: product.description,
      isDefault: product.isDefault
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/loans/products/:id - Update loan product (Admin only, whitelisted fields)
router.put('/products/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }
    const product = await LoanProduct.findById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Loan product not found' });

    const {
      name,
      interestRate,
      maxMonths,
      gracePeriodDays,
      penaltyRatePercent,
      penaltyFlatFee,
      requiredGuarantors,
      description
    } = req.body;

    if (name !== undefined) product.name = String(name).trim();
    if (interestRate !== undefined) product.interestRate = Math.max(0, Number(interestRate));
    if (maxMonths !== undefined) product.maxMonths = Math.max(1, Number(maxMonths));
    if (gracePeriodDays !== undefined) product.gracePeriodDays = Math.max(0, Number(gracePeriodDays));
    if (penaltyRatePercent !== undefined) product.penaltyRatePercent = Math.max(0, Number(penaltyRatePercent));
    if (penaltyFlatFee !== undefined) product.penaltyFlatFee = Math.max(0, Number(penaltyFlatFee));
    if (requiredGuarantors !== undefined) product.requiredGuarantors = Math.max(0, Number(requiredGuarantors));
    if (description !== undefined) product.description = String(description);

    await product.save();
    res.json({
      id: product._id,
      name: product.name,
      interestRate: product.interestRate,
      maxMonths: product.maxMonths,
      gracePeriodDays: product.gracePeriodDays,
      penaltyRatePercent: product.penaltyRatePercent,
      penaltyFlatFee: product.penaltyFlatFee,
      requiredGuarantors: product.requiredGuarantors,
      description: product.description,
      isDefault: product.isDefault
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== LOANS & GUARANTORS ====================

// GET /api/loans - Admin gets all; Members get own loans + loans they guarantee
router.get('/', requireAuth, async (req, res) => {
  try {
    const query = req.user.role === 'Admin'
      ? {}
      : { $or: [{ memberId: req.user.id }, { 'guarantors.memberId': req.user.id }] };
    const loans = await Loan.find(query);
    for (const loan of loans) {
      if (applyAutomatedPenalties(loan)) {
        await loan.save();
      }
    }
    res.json(loans.map(serializeLoan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/loans/member/:memberId - Get loans for a specific member
router.get('/member/:memberId', requireAuth, requireSelfOrAdmin('memberId'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.memberId)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const loans = await Loan.find({ memberId: req.params.memberId });
    for (const loan of loans) {
      if (applyAutomatedPenalties(loan)) {
        await loan.save();
      }
    }
    res.json(loans.map(serializeLoan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/loans/guarantor-requests/:memberId - Loans where member is a guarantor
router.get('/guarantor-requests/:memberId', requireAuth, requireSelfOrAdmin('memberId'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.memberId)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const loans = await Loan.find({ 'guarantors.memberId': req.params.memberId });
    const members = await Member.find();
    const memberMap = new Map(members.map((m) => [String(m._id), m]));

    res.json(loans.map((l) => {
      const applicant = memberMap.get(String(l.memberId));
      return {
        ...serializeLoan(l),
        applicantName: applicant?.name || 'Member'
      };
    }));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/loans - Create new loan (with product rules & digital guarantor workflow)
router.post('/', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user.role === 'Admin';
    const targetMemberId = isAdmin ? req.body.memberId : req.user.id;
    const {
      productId,
      principal,
      interestRate,
      repaymentMonths,
      reason = '',
      status = 'Pending',
      guarantorIds = []
    } = req.body;

    if (!targetMemberId || !isValidObjectId(targetMemberId) || !principal || Number(principal) <= 0 || !repaymentMonths) {
      return res.status(400).json({ error: 'Missing or invalid required loan fields' });
    }

    const member = await Member.findById(targetMemberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const existingBlockingLoan = await Loan.findOne({
      memberId: targetMemberId,
      status: { $in: ['Active', 'Pending', 'AwaitingGuarantors'] }
    });
    if (existingBlockingLoan) {
      return res.status(400).json({ error: 'Member already has an active or pending loan' });
    }

    let product = null;
    if (productId && isValidObjectId(productId)) {
      product = await LoanProduct.findById(productId);
    }
    if (!product) {
      await ensureDefaultLoanProducts();
      product = await LoanProduct.findOne({ isDefault: true }) || await LoanProduct.findOne();
    }

    const uniqueGuarantorIds = [...new Set((guarantorIds || []).map(String))]
      .filter((gid) => isValidObjectId(gid) && gid !== String(targetMemberId));

    const isDirectAdminIssue = isAdmin && status === 'Active';
    const requiredGuarantors = isDirectAdminIssue
      ? 0
      : Math.max(Number(product?.requiredGuarantors ?? MIN_GUARANTOR_COUNT), MIN_GUARANTOR_COUNT);

    if (!isDirectAdminIssue) {
      const borrowerStats = await getMemberContributionStats(targetMemberId);
      if (borrowerStats.contributionMonthsCount < MIN_BORROWER_CONTRIBUTION_MONTHS) {
        return res.status(400).json({
          error: `Loan eligibility requires at least ${MIN_BORROWER_CONTRIBUTION_MONTHS} monthly contributions (you have ${borrowerStats.contributionMonthsCount}).`
        });
      }
      if (borrowerStats.netSavings < MIN_BORROWER_SAVINGS) {
        return res.status(400).json({
          error: `Loan eligibility requires total savings of at least UGX ${MIN_BORROWER_SAVINGS.toLocaleString()} (your savings: UGX ${borrowerStats.netSavings.toLocaleString()}).`
        });
      }
      const maxEligible = borrowerStats.netSavings * 3;
      if (Number(principal) > maxEligible) {
        return res.status(400).json({
          error: `Requested principal exceeds your maximum loan eligibility of UGX ${maxEligible.toLocaleString()} (3x savings).`
        });
      }
      if (uniqueGuarantorIds.length < requiredGuarantors) {
        return res.status(400).json({
          error: `Please select at least ${requiredGuarantors} guarantors with savings of at least UGX ${MIN_GUARANTOR_SAVINGS.toLocaleString()} each.`
        });
      }
    }

    const guarantorDocs = [];
    if (!isDirectAdminIssue && uniqueGuarantorIds.length > 0) {
      const [selectedMembers, balanceMap] = await Promise.all([
        Member.find({ _id: { $in: uniqueGuarantorIds }, role: { $ne: 'Admin' } }),
        buildMemberSavingsBalanceMap()
      ]);
      for (const gm of selectedMembers) {
        const gBal = balanceMap.get(String(gm._id))?.netSavings || 0;
        if (gBal < MIN_GUARANTOR_SAVINGS) {
          return res.status(400).json({
            error: `Guarantor ${gm.name} does not meet the minimum UGX ${MIN_GUARANTOR_SAVINGS.toLocaleString()} savings requirement.`
          });
        }
        guarantorDocs.push({
          memberId: gm._id,
          name: gm.name,
          status: 'Pending'
        });
      }
      if (guarantorDocs.length < requiredGuarantors) {
        return res.status(400).json({
          error: `At least ${requiredGuarantors} valid guarantors with >= UGX ${MIN_GUARANTOR_SAVINGS.toLocaleString()} savings are required.`
        });
      }
    }

    const initialStatus = isDirectAdminIssue
      ? 'Active'
      : (guarantorDocs.length > 0 ? 'AwaitingGuarantors' : 'Pending');

    const newLoan = new Loan({
      memberId: targetMemberId,
      productId: product?._id,
      productName: product?.name || 'Standard Loan',
      principal: Number(principal),
      interestRate: isAdmin && interestRate !== undefined ? Number(interestRate) : Number(product?.interestRate ?? 10),
      repaymentMonths: Math.max(1, Number(repaymentMonths)),
      gracePeriodDays: Number(product?.gracePeriodDays ?? 7),
      penaltyRatePercent: Number(product?.penaltyRatePercent ?? 5),
      penaltyFlatFee: Number(product?.penaltyFlatFee ?? 0),
      requiredGuarantors,
      guarantors: guarantorDocs,
      reason: String(reason || ''),
      status: initialStatus
    });

    await newLoan.save();

    if (initialStatus === 'AwaitingGuarantors') {
      for (const g of guarantorDocs) {
        const gm = await Member.findById(g.memberId);
        if (gm) {
          await dispatchNotification({
            recipientId: String(gm._id),
            recipientName: gm.name,
            recipientPhone: gm.phoneNumber,
            type: 'GuarantorRequest',
            title: 'Loan Guarantor Request',
            message: `${member.name} has requested you to guarantee a ${newLoan.productName} of UGX ${Number(principal).toLocaleString()} for ${repaymentMonths} month(s). Open the app to Accept or Decline.`
          });
        }
      }
    } else if (initialStatus === 'Pending') {
      await dispatchNotification({
        recipientId: 'admin',
        recipientName: 'Loan Officer',
        type: 'LoanStatus',
        title: 'New Loan Application Ready',
        message: `${member.name} applied for a ${newLoan.productName} of UGX ${Number(principal).toLocaleString()}.`
      });
    } else if (initialStatus === 'Active') {
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'LoanStatus',
        title: 'Loan Issued',
        message: `Dear ${member.name}, your ${newLoan.productName} of UGX ${Number(principal).toLocaleString()} has been issued.`
      });
    }

    res.status(201).json(serializeLoan(newLoan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/loans/:id/guarantor-respond - Guarantor accepts or declines digitally
router.patch('/:id/guarantor-respond', requireAuth, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid loan ID' });
    }
    const actorMemberId = req.user.role === 'Admin' && req.body.memberId ? req.body.memberId : req.user.id;
    const { decision, note = '' } = req.body;

    if (!actorMemberId || !['Accepted', 'Declined'].includes(decision)) {
      return res.status(400).json({ error: 'Valid decision (Accepted/Declined) required' });
    }

    const loan = await Loan.findById(req.params.id);
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }
    if (loan.status !== 'AwaitingGuarantors') {
      return res.status(400).json({ error: `Cannot respond to guarantor request while loan status is ${loan.status}` });
    }

    const entry = loan.guarantors.find((g) => String(g.memberId) === String(actorMemberId));
    if (!entry) {
      return res.status(403).json({ error: 'You are not listed as a guarantor on this loan' });
    }
    if (entry.status !== 'Pending') {
      return res.status(400).json({ error: `You have already ${entry.status.toLowerCase()} this guarantor request` });
    }

    if (decision === 'Accepted') {
      const gStats = await getMemberContributionStats(actorMemberId);
      if (gStats.netSavings < MIN_GUARANTOR_SAVINGS) {
        return res.status(400).json({
          error: `Guarantors must maintain at least UGX ${MIN_GUARANTOR_SAVINGS.toLocaleString()} in net savings (your balance: UGX ${gStats.netSavings.toLocaleString()}).`
        });
      }
    }

    entry.status = decision;
    entry.note = String(note || '');
    entry.respondedAt = new Date();

    const applicant = await Member.findById(loan.memberId);

    if (decision === 'Declined') {
      loan.status = 'Rejected';
      await loan.save();

      if (applicant) {
        await dispatchNotification({
          recipientId: String(applicant._id),
          recipientName: applicant.name,
          recipientPhone: applicant.phoneNumber,
          type: 'LoanStatus',
          title: 'Guarantor Declined Loan Request',
          message: `Dear ${applicant.name}, guarantor ${entry.name} declined your loan request of UGX ${Number(loan.principal).toLocaleString()}${note ? ` (Note: ${note})` : ''}.`
        });
      }
      return res.json(serializeLoan(loan));
    }

    const acceptedCount = loan.guarantors.filter((g) => g.status === 'Accepted').length;
    const needed = Math.max(loan.requiredGuarantors || loan.guarantors.length, 1);

    if (acceptedCount >= needed && loan.status === 'AwaitingGuarantors') {
      loan.status = 'Pending';
      loan.guarantorsApprovedAt = new Date();
      await loan.save();

      // Notify loan officer ONLY once all required guarantors approve
      await dispatchNotification({
        recipientId: 'admin',
        recipientName: 'Loan Officer',
        type: 'LoanStatus',
        title: 'Guarantors Approved — Loan Ready for Review',
        message: `All ${acceptedCount} required guarantor(s) approved ${applicant?.name || 'Member'}'s ${loan.productName} application for UGX ${Number(loan.principal).toLocaleString()}. Ready for approval.`
      });

      if (applicant) {
        await dispatchNotification({
          recipientId: String(applicant._id),
          recipientName: applicant.name,
          recipientPhone: applicant.phoneNumber,
          type: 'LoanStatus',
          title: 'All Guarantors Approved',
          message: `Great news ${applicant.name}! All required guarantors approved your UGX ${Number(loan.principal).toLocaleString()} loan. It has now been forwarded to the Loan Officer for final approval.`
        });
      }
    } else {
      await loan.save();
    }

    res.json(serializeLoan(loan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/loans/:loanId/repayment - Record loan repayment (Admin only)
router.post('/:loanId/repayment', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.loanId)) {
      return res.status(400).json({ error: 'Invalid loan ID' });
    }
    const { amount, paymentMethod = 'Cash', transactionId = '' } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Valid repayment amount required' });
    }

    const loan = await Loan.findById(req.params.loanId);
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    applyAutomatedPenalties(loan);
    const split = allocateRepaymentWaterfall(loan, Number(amount));

    loan.repayments.push({
      amount: Number(amount),
      penaltyPaid: split.penaltyPaid,
      interestPaid: split.interestPaid,
      principalPaid: split.principalPaid,
      paymentMethod: String(paymentMethod || 'Cash'),
      transactionId: String(transactionId || '')
    });

    const summaryAfter = computeLoanSummary(loan);
    if (summaryAfter.remainingBalance <= 0) {
      loan.status = 'Paid';
    }

    await loan.save();

    const member = await Member.findById(loan.memberId);
    if (member) {
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'RepaymentReceipt',
        title: 'Loan Repayment Receipt',
        message: `Dear ${member.name}, we received UGX ${Number(amount).toLocaleString()} (${paymentMethod}) applied to Penalty: UGX ${split.penaltyPaid.toLocaleString()}, Interest: UGX ${split.interestPaid.toLocaleString()}, Principal: UGX ${split.principalPaid.toLocaleString()}. Remaining balance: UGX ${summaryAfter.remainingBalance.toLocaleString()}.`
      });
    }

    res.json(serializeLoan(loan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/loans/stats/total-issued - Get total loans issued
router.get('/stats/total-issued', requireAuth, async (req, res) => {
  try {
    const result = await Loan.aggregate([
      { $match: { status: { $in: ['Active', 'Paid'] } } },
      { $group: { _id: null, total: { $sum: '$principal' } } }
    ]);
    const total = result.length > 0 ? result[0].total : 0;
    res.json({ total });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/loans/stats/total-repayments - Get total repayments
router.get('/stats/total-repayments', requireAuth, async (req, res) => {
  try {
    const result = await Loan.aggregate([
      { $unwind: '$repayments' },
      { $group: { _id: null, total: { $sum: '$repayments.amount' } } }
    ]);
    const total = result.length > 0 ? result[0].total : 0;
    res.json({ total });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/loans/:id/approve - Approve a loan (Admin only)
router.patch('/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid loan ID' });
    }
    const existing = await Loan.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Loan not found' });
    if (existing.status !== 'Pending') {
      return res.status(400).json({
        error: existing.status === 'AwaitingGuarantors'
          ? 'Cannot approve loan before the required guarantors accept.'
          : `Loan cannot be approved while status is ${existing.status}.`
      });
    }

    const loan = await Loan.findOneAndUpdate(
      { _id: req.params.id, status: 'Pending' },
      { status: 'Active', date: new Date() },
      { returnDocument: 'after' }
    );
    if (!loan) return res.status(400).json({ error: 'Loan status changed before approval completed.' });

    const member = await Member.findById(loan.memberId);
    if (member) {
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'LoanStatus',
        title: 'Loan Approved & Disbursed',
        message: `Congratulations ${member.name}! Your ${loan.productName} application of UGX ${Number(loan.principal).toLocaleString()} has been approved.`
      });
    }

    res.json(serializeLoan(loan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/loans/:id/reject - Reject a loan (Admin only)
router.patch('/:id/reject', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid loan ID' });
    }
    const existing = await Loan.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Loan not found' });
    if (!['Pending', 'AwaitingGuarantors'].includes(existing.status)) {
      return res.status(400).json({ error: `Cannot reject loan while status is ${existing.status}.` });
    }

    const loan = await Loan.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['Pending', 'AwaitingGuarantors'] } },
      { status: 'Rejected' },
      { returnDocument: 'after' }
    );
    if (!loan) return res.status(400).json({ error: 'Loan status changed before rejection completed.' });

    const member = await Member.findById(loan.memberId);
    if (member) {
      await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'LoanStatus',
        title: 'Loan Application Rejected',
        message: `Dear ${member.name}, your ${loan.productName} application of UGX ${Number(loan.principal).toLocaleString()} was not approved.`
      });
    }

    res.json(serializeLoan(loan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

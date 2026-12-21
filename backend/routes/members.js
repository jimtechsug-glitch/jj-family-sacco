import express from 'express';
import Member from '../models/Member.js';
import Savings from '../models/Savings.js';
import Loan from '../models/Loan.js';
import Withdrawal from '../models/Withdrawal.js';
import { dispatchNotification } from '../services/notificationService.js';
import {
  buildMemberSavingsBalanceMap,
  MIN_GUARANTOR_SAVINGS
} from '../services/saccoFinance.js';
import {
  hashPassword,
  isValidObjectId,
  requireAdmin,
  requireAuth,
  requireSelfOrAdmin
} from '../middleware/auth.js';

const router = express.Router();

const serializeMember = (m) => ({
  id: String(m._id),
  name: m.name,
  username: m.username,
  role: m.role,
  phoneNumber: m.phoneNumber,
  joinedAt: (m.joinedDate || new Date()).toISOString().split('T')[0],
  shares: m.shares || 0,
  shareCapital: m.shareCapital || 0,
  nationalId: m.nationalId || '',
  dateOfBirth: m.dateOfBirth || '',
  address: m.address || '',
  occupation: m.occupation || '',
  passportPhoto: m.passportPhoto || '',
  nextOfKin: m.nextOfKin || {
    fullName: '',
    relationship: '',
    phoneNumber: '',
    nationalId: '',
    address: ''
  },
  kycStatus: m.kycStatus || 'Incomplete',
  membershipStatus: m.membershipStatus || 'Approved'
});

const serializeDirectoryMember = (m, balEntry = null) => {
  const netSavings = balEntry ? balEntry.netSavings : 0;
  return {
    id: String(m._id),
    name: m.name,
    role: m.role,
    joinedAt: (m.joinedDate || new Date()).toISOString().split('T')[0],
    eligibleAsGuarantor: netSavings >= MIN_GUARANTOR_SAVINGS
  };
};

// Helper function to generate credentials
const generateCredentials = (name) => {
  const username = name.split(' ').join('').toLowerCase() + Math.floor(Math.random() * 1000);
  const password = Math.random().toString(36).slice(-8);
  return { username, password };
};

// GET /api/members - Admin gets full profiles; Members get own full profile + guarantor eligibility directory
router.get('/', requireAuth, async (req, res) => {
  try {
    const [members, balanceMap] = await Promise.all([
      Member.find(),
      buildMemberSavingsBalanceMap()
    ]);
    if (req.user.role === 'Admin') {
      return res.json(members.map((m) => {
        const bal = balanceMap.get(String(m._id));
        return {
          ...serializeMember(m),
          netSavings: bal ? bal.netSavings : 0,
          contributionMonthsCount: bal ? bal.months.size : 0,
          eligibleAsGuarantor: (bal ? bal.netSavings : 0) >= MIN_GUARANTOR_SAVINGS
        };
      }));
    }
    return res.json(
      members
        .filter((m) => String(m._id) === String(req.user.id) || (m.membershipStatus || 'Approved') === 'Approved')
        .map((m) => {
          const bal = balanceMap.get(String(m._id));
          if (String(m._id) === String(req.user.id)) {
            return {
              ...serializeMember(m),
              netSavings: bal ? bal.netSavings : 0,
              contributionMonthsCount: bal ? bal.months.size : 0,
              eligibleAsGuarantor: (bal ? bal.netSavings : 0) >= MIN_GUARANTOR_SAVINGS
            };
          }
          return serializeDirectoryMember(m, bal);
        })
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/members - Add new member (Admin only)
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const {
      name,
      role = 'Member',
      phoneNumber = '',
      nationalId = '',
      dateOfBirth = '',
      address = '',
      occupation = '',
      passportPhoto = '',
      nextOfKin = {},
      shares = 0,
      shareCapital = 0
    } = req.body;

    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Member name required' });
    }

    const allowedRoles = ['Member', 'Chairman', 'Treasurer', 'Secretary', 'Admin'];
    const safeRole = allowedRoles.includes(role) ? role : 'Member';

    const { username, password: plainPassword } = generateCredentials(name);
    const hasKyc = Boolean(nationalId && nextOfKin?.fullName && nextOfKin?.phoneNumber);

    const newMember = new Member({
      name: name.trim(),
      username,
      password: hashPassword(plainPassword),
      role: safeRole,
      phoneNumber,
      nationalId,
      dateOfBirth,
      address,
      occupation,
      passportPhoto,
      nextOfKin,
      shares: Number(shares) || 0,
      shareCapital: Number(shareCapital) || (Number(shares) || 0) * 50000,
      kycStatus: hasKyc ? 'Verified' : 'Incomplete',
      membershipStatus: 'Approved'
    });

    await newMember.save();

    // Return plaintext temporary password ONCE upon creation so Admin can share it
    res.status(201).json({
      ...serializeMember(newMember),
      password: plainPassword
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/members/:id - Update member (Admin only, whitelisted fields)
router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }

    const member = await Member.findById(req.params.id);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const { name, role, phoneNumber, username, password } = req.body;
    if (name !== undefined) member.name = String(name).trim();
    if (role !== undefined && ['Member', 'Chairman', 'Treasurer', 'Secretary', 'Admin'].includes(role)) {
      member.role = role;
    }
    if (phoneNumber !== undefined) member.phoneNumber = String(phoneNumber);
    if (username !== undefined) member.username = String(username).trim();
    if (password && String(password).trim().length >= 4) {
      member.password = hashPassword(String(password));
    }

    await member.save();
    res.json(serializeMember(member));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/members/:id/kyc - Update member KYC, passport photo, and next-of-kin
router.put('/:id/kyc', requireAuth, requireSelfOrAdmin('id'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }

    const {
      phoneNumber,
      nationalId,
      dateOfBirth,
      address,
      occupation,
      passportPhoto,
      nextOfKin,
      shares,
      shareCapital,
      kycStatus
    } = req.body;

    const member = await Member.findById(req.params.id);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    if (phoneNumber !== undefined) member.phoneNumber = String(phoneNumber);
    if (nationalId !== undefined) member.nationalId = String(nationalId);
    if (dateOfBirth !== undefined) member.dateOfBirth = String(dateOfBirth);
    if (address !== undefined) member.address = String(address);
    if (occupation !== undefined) member.occupation = String(occupation);
    if (passportPhoto !== undefined) {
      const photoStr = String(passportPhoto);
      if (photoStr === '' || photoStr.startsWith('data:image/')) {
        member.passportPhoto = photoStr;
      }
    }
    if (nextOfKin !== undefined && typeof nextOfKin === 'object') {
      member.nextOfKin = {
        fullName: String(nextOfKin.fullName || ''),
        relationship: String(nextOfKin.relationship || ''),
        phoneNumber: String(nextOfKin.phoneNumber || ''),
        nationalId: String(nextOfKin.nationalId || ''),
        address: String(nextOfKin.address || '')
      };
    }

    if (req.user.role === 'Admin') {
      if (shares !== undefined) {
        member.shares = Math.max(0, Number(shares) || 0);
        if (shareCapital === undefined) {
          member.shareCapital = member.shares * 50000;
        }
      }
      if (shareCapital !== undefined) {
        member.shareCapital = Math.max(0, Number(shareCapital) || 0);
      }
      if (kycStatus && ['Incomplete', 'Submitted', 'Verified'].includes(kycStatus)) {
        member.kycStatus = kycStatus;
      }
    } else if (member.nationalId && member.nextOfKin?.fullName && member.nextOfKin?.phoneNumber) {
      member.kycStatus = 'Submitted';
    }

    await member.save();
    res.json(serializeMember(member));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/members/:id/approve - Admin approves a self-registered member
router.patch('/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const existing = await Member.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Member not found' });
    }
    if ((existing.membershipStatus || 'Approved') === 'Approved') {
      return res.status(400).json({ error: 'Member is already approved' });
    }

    const updated = await Member.findOneAndUpdate(
      { _id: req.params.id, membershipStatus: { $in: ['Pending', 'Rejected'] } },
      { membershipStatus: 'Approved', kycStatus: existing.nationalId ? 'Verified' : existing.kycStatus },
      { returnDocument: 'after' }
    );
    if (!updated) {
      return res.status(400).json({ error: 'Member approval status already changed' });
    }

    await dispatchNotification({
      recipientId: String(updated._id),
      recipientName: updated.name,
      recipientPhone: updated.phoneNumber,
      type: 'System',
      title: 'SACCO Membership Approved',
      message: `Welcome ${updated.name}! Your J&J Family SACCO membership has been approved. You can now log in using username "${updated.username}".`
    });

    res.json(serializeMember(updated));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/members/:id/reject - Admin rejects a self-registered member
router.patch('/:id/reject', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const existing = await Member.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Member not found' });
    }
    if ((existing.membershipStatus || 'Approved') !== 'Pending') {
      return res.status(400).json({ error: `Cannot reject member with status ${existing.membershipStatus}` });
    }

    const updated = await Member.findOneAndUpdate(
      { _id: req.params.id, membershipStatus: 'Pending' },
      { membershipStatus: 'Rejected' },
      { returnDocument: 'after' }
    );
    if (!updated) {
      return res.status(400).json({ error: 'Member status already changed' });
    }

    await dispatchNotification({
      recipientId: String(updated._id),
      recipientName: updated.name,
      recipientPhone: updated.phoneNumber,
      type: 'System',
      title: 'SACCO Membership Declined',
      message: `Dear ${updated.name}, your J&J Family SACCO membership application was not approved. Please contact the SACCO Admin for details.`
    });

    res.json(serializeMember(updated));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/members/:id - Delete member (Admin only)
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const memberId = req.params.id;
    await Member.findByIdAndDelete(memberId);
    await Savings.deleteMany({ memberId });
    await Loan.deleteMany({ memberId });
    await Withdrawal.deleteMany({ memberId });

    res.json({ message: 'Member and related data deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/members/airtel-money - Process manual Airtel Money payment
router.post('/airtel-money', requireAuth, async (req, res) => {
  try {
    const targetMemberId = req.user.role === 'Admin' ? req.body.memberId : req.user.id;
    const { amount, transactionId, category = 'Savings' } = req.body;

    if (!targetMemberId || !amount || Number(amount) <= 0 || !transactionId) {
      return res.status(400).json({ error: 'Valid member ID, amount, and Transaction ID are required' });
    }

    const member = await Member.findById(targetMemberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const safeCategory = ['Savings', 'Shares'].includes(category) ? category : 'Savings';

    const newSaving = new Savings({
      memberId: targetMemberId,
      amount: Number(amount),
      category: safeCategory,
      transactionId: String(transactionId).trim(),
      paymentMethod: 'Airtel Money',
      status: 'Pending'
    });
    await newSaving.save();

    await dispatchNotification({
      recipientId: String(member._id),
      recipientName: member.name,
      recipientPhone: member.phoneNumber,
      type: 'DepositReceipt',
      title: 'Airtel Money Deposit Submitted',
      message: `Your ${safeCategory.toLowerCase()} submission of UGX ${Number(amount).toLocaleString()} (Ref: ${transactionId}) has been received and is awaiting admin verification.`
    });

    await dispatchNotification({
      recipientId: 'admin',
      recipientName: 'SACCO Admin',
      type: 'System',
      title: 'Pending Airtel Money Verification',
      message: `${member.name} submitted UGX ${Number(amount).toLocaleString()} via Airtel Money (Ref: ${transactionId}).`
    });

    res.json({
      message: 'Payment details submitted successfully. Awaiting admin verification.',
      memberId: targetMemberId,
      amount: Number(amount),
      transactionId
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

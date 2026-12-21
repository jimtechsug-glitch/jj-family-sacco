import express from 'express';
import Member from '../models/Member.js';
import { dispatchNotification } from '../services/notificationService.js';
import {
  hashPassword,
  requireAuth,
  signToken,
  verifyPassword
} from '../middleware/auth.js';

const router = express.Router();
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Adallyn2290';

const buildUniqueUsername = async (fullName, requestedUsername = '') => {
  const cleanRequested = String(requestedUsername || '').trim().toLowerCase().replace(/\s+/g, '');
  if (cleanRequested) {
    if (cleanRequested === 'admin') {
      return { error: 'That username is reserved. Please choose another.' };
    }
    const exists = await Member.findOne({ username: cleanRequested });
    if (exists) {
      return { error: 'That username is already taken. Please choose another.' };
    }
    return { username: cleanRequested };
  }

  const base = String(fullName || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 18) || 'member';

  for (let i = 0; i < 10; i += 1) {
    const candidate = `${base}${Math.floor(100 + Math.random() * 900)}`;
    if (candidate === 'admin') continue;
    const exists = await Member.findOne({ username: candidate });
    if (!exists) return { username: candidate };
  }
  return { username: `${base}${Date.now().toString().slice(-5)}` };
};

// POST /api/auth/register - Public self-registration (requires Admin approval)
router.post('/register', async (req, res) => {
  try {
    const rawName = req.body.fullName || req.body.name || '';
    const fullName = String(rawName).trim();
    const nationalId = String(req.body.nationalId || '').trim().toUpperCase();
    const phoneNumber = String(req.body.phoneNumber || '').trim();
    const kinName = String(req.body.nextOfKinName || req.body.nextOfKin?.fullName || '').trim();
    const kinPhone = String(req.body.nextOfKinPhone || req.body.nextOfKin?.phoneNumber || '').trim();
    const kinRelationship = String(req.body.nextOfKinRelationship || req.body.nextOfKin?.relationship || '').trim();
    const password = String(req.body.password || '');

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name is required' });
    }
    if (!nationalId || nationalId.length < 5) {
      return res.status(400).json({ error: 'Valid National ID (NIN) is required' });
    }
    if (!phoneNumber || phoneNumber.replace(/[^\d]/g, '').length < 9) {
      return res.status(400).json({ error: 'Valid phone number is required' });
    }
    if (!kinName || kinName.length < 2) {
      return res.status(400).json({ error: 'Next of kin full name is required' });
    }
    if (!kinPhone || kinPhone.replace(/[^\d]/g, '').length < 9) {
      return res.status(400).json({ error: 'Valid next of kin phone number is required' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }

    const existingNin = await Member.findOne({ nationalId });
    if (existingNin) {
      return res.status(409).json({
        error: existingNin.membershipStatus === 'Pending'
          ? 'An application with this NIN is already pending admin approval.'
          : 'A member with this NIN is already registered.'
      });
    }

    const usernameResult = await buildUniqueUsername(fullName, req.body.username);
    if (usernameResult.error) {
      return res.status(400).json({ error: usernameResult.error });
    }

    const newMember = new Member({
      name: fullName,
      username: usernameResult.username,
      password: hashPassword(password),
      role: 'Member',
      phoneNumber,
      nationalId,
      nextOfKin: {
        fullName: kinName,
        relationship: kinRelationship,
        phoneNumber: kinPhone,
        nationalId: '',
        address: ''
      },
      kycStatus: 'Submitted',
      membershipStatus: 'Pending'
    });

    await newMember.save();

    await dispatchNotification({
      recipientId: 'admin',
      recipientName: 'SACCO Admin',
      type: 'System',
      title: 'New Member Registration Pending Approval',
      message: `${fullName} (${phoneNumber}, NIN: ${nationalId}) requested to join. Next of kin: ${kinName} (${kinPhone}). Review under Members & KYC → Pending Approvals.`
    });

    res.status(201).json({
      message: 'Registration submitted successfully! Please wait for admin approval before logging in.',
      name: newMember.name,
      username: newMember.username,
      membershipStatus: newMember.membershipStatus
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ error: 'That username is already taken. Please try again.' });
    }
    res.status(500).json({ error: error.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password required' });
    }

    const cleanUsername = username.trim();

    // Special check for default admin account (accepts 'admin' or 'Admin')
    if (cleanUsername.toLowerCase() === 'admin' && verifyPassword(password, DEFAULT_ADMIN_PASSWORD)) {
      const user = { id: 'admin', username: 'admin', name: 'SACCO Admin', role: 'Admin' };
      return res.json({
        user,
        token: signToken(user)
      });
    }

    // Check member credentials in MongoDB
    const member = await Member.findOne({
      $or: [
        { username: cleanUsername },
        { name: cleanUsername }
      ]
    });

    if (member && verifyPassword(password, member.password)) {
      const mStatus = member.membershipStatus || 'Approved';
      if (mStatus === 'Pending') {
        return res.status(403).json({ error: 'Your membership application is awaiting admin approval.' });
      }
      if (mStatus === 'Rejected') {
        return res.status(403).json({ error: 'Your membership application was declined. Please contact the SACCO Admin.' });
      }

      // Upgrade legacy plaintext passwords in-place to salted scrypt hashes
      if (!String(member.password).startsWith('scrypt:')) {
        member.password = hashPassword(password);
        await member.save();
      }

      const appRole = member.role === 'Admin' ? 'Admin' : 'Member';
      const user = {
        id: String(member._id),
        username: member.username,
        name: member.name,
        role: appRole,
        memberRole: member.role,
        phoneNumber: member.phoneNumber
      };
      return res.json({
        user,
        token: signToken({ id: user.id, username: user.username, name: user.name, role: appRole })
      });
    }

    return res.status(401).json({ error: 'Invalid username or password' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/auth/me - Verify token & return current user session
router.get('/me', requireAuth, async (req, res) => {
  try {
    if (req.user.id === 'admin') {
      return res.json({ user: { id: 'admin', username: 'admin', name: 'SACCO Admin', role: 'Admin' } });
    }
    const member = await Member.findById(req.user.id);
    if (!member) {
      return res.status(401).json({ error: 'Session account no longer exists' });
    }
    if ((member.membershipStatus || 'Approved') !== 'Approved') {
      return res.status(401).json({ error: 'Account is not approved for access' });
    }
    return res.json({
      user: {
        id: String(member._id),
        username: member.username,
        name: member.name,
        role: member.role === 'Admin' ? 'Admin' : 'Member',
        memberRole: member.role,
        phoneNumber: member.phoneNumber
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.json({ message: 'Logged out successfully' });
});

// POST /api/auth/change-password
router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || String(newPassword).length < 4) {
      return res.status(400).json({ error: 'Current password and new password (min 4 chars) required' });
    }

    if (req.user.id === 'admin') {
      if (!verifyPassword(currentPassword, DEFAULT_ADMIN_PASSWORD)) {
        return res.status(401).json({ error: 'Invalid current password' });
      }
      return res.json({ message: 'Admin password is managed via server environment configuration.' });
    }

    const member = await Member.findById(req.user.id);
    if (!member) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!verifyPassword(currentPassword, member.password)) {
      return res.status(401).json({ error: 'Invalid current password' });
    }

    member.password = hashPassword(newPassword);
    await member.save();

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

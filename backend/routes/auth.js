import express from 'express';
import Member from '../models/Member.js';
import {
  hashPassword,
  requireAuth,
  signToken,
  verifyPassword
} from '../middleware/auth.js';

const router = express.Router();
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Adallyn2290';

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

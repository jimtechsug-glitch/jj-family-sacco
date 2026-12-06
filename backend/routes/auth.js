import express from 'express';
import Member from '../models/Member.js';

const router = express.Router();
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Adallyn2290';

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }

    // Special check for default admin account (accepts 'admin' or 'Admin')
    if (username.trim().toLowerCase() === 'admin' && password === DEFAULT_ADMIN_PASSWORD) {
      return res.json({
        user: { username: 'admin', role: 'Admin', id: 'admin' },
        token: Buffer.from(`admin:${DEFAULT_ADMIN_PASSWORD}`).toString('base64')
      });
    }

    // Check member credentials in MongoDB (Check both username and name for compatibility)
    const member = await Member.findOne({ 
      $or: [
        { username: username },
        { name: username }
      ]
    });
    if (member && member.password === password) {
      return res.json({
        user: {
          id: member._id,
          name: member.name,
          role: member.role,
          phoneNumber: member.phoneNumber
        },
        token: Buffer.from(`${member._id}:${member.password}`).toString('base64')
      });
    }

    res.status(401).json({ error: 'Invalid username or password' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/auth/change-password
router.post('/change-password', async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [userId, storedPassword] = decoded.split(':');

    if (userId === 'admin') {
      // For hardcoded admin
      if (currentPassword !== DEFAULT_ADMIN_PASSWORD) {
        return res.status(401).json({ error: 'Invalid current password' });
      }
      return res.json({ message: 'Password change not allowed for hardcoded admin via API' });
    }

    const member = await Member.findById(userId);
    if (!member) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (member.password !== currentPassword) {
      return res.status(401).json({ error: 'Invalid current password' });
    }

    member.password = newPassword;
    await member.save();

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

import express from 'express';
import Notification from '../models/Notification.js';
import { runDueReminders } from '../services/notificationService.js';
import { isValidObjectId, requireAdmin, requireAuth, requireSelfOrAdmin } from '../middleware/auth.js';

const router = express.Router();

// GET /api/notifications/:recipientId - Get notifications for member or 'admin'
router.get('/:recipientId', requireAuth, requireSelfOrAdmin('recipientId'), async (req, res) => {
  try {
    const items = await Notification.find({ recipientId: req.params.recipientId })
      .sort({ createdAt: -1 })
      .limit(50);

    res.json(items.map((n) => ({
      id: n._id,
      recipientId: n.recipientId,
      recipientName: n.recipientName,
      recipientPhone: n.recipientPhone,
      type: n.type,
      title: n.title,
      message: n.message,
      read: n.read,
      channels: n.channels,
      whatsappLink: n.whatsappLink,
      createdAt: n.createdAt
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/notifications/:id/read - Mark one notification read
router.patch('/:id/read', requireAuth, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid notification ID' });
    }
    const item = await Notification.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Notification not found' });

    const expectedRecipient = req.user.role === 'Admin' ? 'admin' : String(req.user.id);
    if (req.user.role !== 'Admin' && String(item.recipientId) !== expectedRecipient) {
      return res.status(403).json({ error: 'Not authorized to update this notification' });
    }

    item.read = true;
    await item.save();
    res.json({ id: item._id, read: item.read });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/notifications/read-all/:recipientId - Mark all notifications read
router.patch('/read-all/:recipientId', requireAuth, requireSelfOrAdmin('recipientId'), async (req, res) => {
  try {
    await Notification.updateMany(
      { recipientId: req.params.recipientId, read: false },
      { read: true }
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/notifications/run-reminders - Admin only: trigger SMS/Push/WhatsApp reminder sweep
router.post('/run-reminders', requireAuth, requireAdmin, async (req, res) => {
  try {
    const count = await runDueReminders({ includeSavingsReminder: true });
    res.json({ sentCount: count, message: `Processed reminders (${count} new notification(s) created).` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

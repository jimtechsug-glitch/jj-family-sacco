import express from 'express';
import Savings from '../models/Savings.js';
import Member from '../models/Member.js';

const router = express.Router();

// GET /api/savings - Get all savings records
router.get('/', async (req, res) => {
  try {
    const savings = await Savings.find();
    res.json(savings.map(s => ({
      id: s._id,
      memberId: s.memberId,
      amount: s.amount,
      status: s.status,
      paymentMethod: s.paymentMethod,
      transactionId: s.transactionId,
      date: s.date.toISOString().split('T')[0]
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/savings/member/:memberId - Get savings for a specific member
router.get('/member/:memberId', async (req, res) => {
  try {
    const savings = await Savings.find({ memberId: req.params.memberId });
    res.json(savings.map(s => ({
      id: s._id,
      memberId: s.memberId,
      amount: s.amount,
      status: s.status,
      paymentMethod: s.paymentMethod,
      transactionId: s.transactionId,
      date: s.date.toISOString().split('T')[0]
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/savings - Add new savings record
router.post('/', async (req, res) => {
  try {
    const { memberId, amount, date } = req.body;

    if (!memberId || !amount) {
      return res.status(400).json({ error: 'Member ID and amount required' });
    }

    let parsedDate = new Date();
    if (date) {
      if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const [year, month, day] = date.split('-').map(Number);
        parsedDate = new Date(Date.UTC(year, month - 1, day));
        if (
          parsedDate.getUTCFullYear() !== year ||
          parsedDate.getUTCMonth() !== month - 1 ||
          parsedDate.getUTCDate() !== day
        ) {
          return res.status(400).json({ error: 'Invalid date' });
        }
      } else {
        parsedDate = new Date(date);
        if (Number.isNaN(parsedDate.getTime())) {
          return res.status(400).json({ error: 'Invalid date' });
        }
      }
    }

    const member = await Member.findById(memberId);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    const newSaving = new Savings({
      memberId,
      amount: Number(amount),
      paymentMethod: 'Cash',
      status: 'Verified',
      date: parsedDate
    });

    await newSaving.save();

    res.status(201).json({
      id: newSaving._id,
      memberId: newSaving.memberId,
      amount: newSaving.amount,
      status: newSaving.status,
      paymentMethod: newSaving.paymentMethod,
      transactionId: newSaving.transactionId,
      date: newSaving.date.toISOString().split('T')[0]
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/savings/stats/total - Get total savings
router.get('/stats/total', async (req, res) => {
  try {
    const result = await Savings.aggregate([
      { $match: { status: 'Verified' } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ]);
    const total = result.length > 0 ? result[0].total : 0;
    res.json({ total });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/savings/:id/verify - Verify a pending saving
router.patch('/:id/verify', async (req, res) => {
  try {
    const saving = await Savings.findByIdAndUpdate(
      req.params.id,
      { status: 'Verified' },
      { returnDocument: 'after' }
    );

    if (!saving) {
      return res.status(404).json({ error: 'Saving record not found' });
    }

    res.json(saving);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

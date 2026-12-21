import mongoose from 'mongoose';

const contingentEntrySchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['MonthlyContribution', 'WithdrawalFee', 'ManualCredit', 'AdminWithdrawal'],
    required: true
  },
  direction: {
    type: String,
    enum: ['Credit', 'Debit'],
    required: true
  },
  amount: { type: Number, required: true },
  memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member' },
  memberName: { type: String, default: '' },
  monthKey: { type: String, default: '' }, // e.g. '2027-02' for monthly auto-deductions
  withdrawalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Withdrawal' },
  description: { type: String, default: '' },
  dedupeKey: { type: String, default: undefined },
  date: { type: Date, default: Date.now }
});

contingentEntrySchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string', $gt: '' } } }
);
contingentEntrySchema.index({ date: -1 });

export default mongoose.model('ContingentEntry', contingentEntrySchema);

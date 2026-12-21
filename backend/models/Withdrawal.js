import mongoose from 'mongoose';

const withdrawalSchema = new mongoose.Schema({
  memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  grossAmount: { type: Number, required: true },
  contingentFee: { type: Number, required: true }, // 10% deduction transferred to Contingent Fund
  netAmount: { type: Number, required: true }, // 90% paid out to member
  paymentMethod: { type: String, default: 'Mobile Money' },
  phoneNumber: { type: String, default: '' },
  reason: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  adminNote: { type: String, default: '' },
  requestedAt: { type: Date, default: Date.now },
  processedAt: { type: Date }
});

withdrawalSchema.index({ memberId: 1, requestedAt: -1 });

export default mongoose.model('Withdrawal', withdrawalSchema);

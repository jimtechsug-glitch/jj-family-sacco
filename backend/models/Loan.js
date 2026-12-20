import mongoose from 'mongoose';

const repaymentSchema = new mongoose.Schema({
  amount: { type: Number, required: true },
  penaltyPaid: { type: Number, default: 0 },
  interestPaid: { type: Number, default: 0 },
  principalPaid: { type: Number, default: 0 },
  paymentMethod: { type: String, default: 'Cash' },
  transactionId: { type: String, default: '' },
  date: { type: Date, default: Date.now }
});

const penaltySchema = new mongoose.Schema({
  amount: { type: Number, required: true },
  reason: { type: String, default: 'Late installment fee' },
  installmentNumber: { type: Number, required: true },
  appliedAt: { type: Date, default: Date.now }
});

const guarantorSchema = new mongoose.Schema({
  memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  name: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'Accepted', 'Declined'], default: 'Pending' },
  note: { type: String, default: '' },
  respondedAt: { type: Date }
}, { _id: false });

const loanSchema = new mongoose.Schema({
  memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'LoanProduct' },
  productName: { type: String, default: 'Standard Loan' },
  principal: { type: Number, required: true },
  interestRate: { type: Number, required: true },
  repaymentMonths: { type: Number, required: true },
  gracePeriodDays: { type: Number, default: 7 },
  penaltyRatePercent: { type: Number, default: 5 },
  penaltyFlatFee: { type: Number, default: 0 },
  requiredGuarantors: { type: Number, default: 0 },
  guarantors: [guarantorSchema],
  status: {
    type: String,
    enum: ['AwaitingGuarantors', 'Pending', 'Active', 'Paid', 'Rejected'],
    default: 'Pending'
  },
  reason: { type: String, default: '' },
  date: { type: Date, default: Date.now },
  guarantorsApprovedAt: { type: Date },
  repayments: [repaymentSchema],
  penalties: [penaltySchema]
});

export default mongoose.model('Loan', loanSchema);

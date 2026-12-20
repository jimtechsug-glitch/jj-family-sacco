import mongoose from 'mongoose';

const loanProductSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  interestRate: { type: Number, required: true, default: 10 },
  maxMonths: { type: Number, required: true, default: 12 },
  gracePeriodDays: { type: Number, required: true, default: 7 },
  penaltyRatePercent: { type: Number, required: true, default: 5 },
  penaltyFlatFee: { type: Number, required: true, default: 0 },
  requiredGuarantors: { type: Number, required: true, default: 2 },
  description: { type: String, default: '' },
  isDefault: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('LoanProduct', loanProductSchema);

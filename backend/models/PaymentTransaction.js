import mongoose from 'mongoose';

const paymentTransactionSchema = new mongoose.Schema({
  memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  txRef: { type: String, required: true, unique: true },
  flwRef: { type: String, default: '' },
  flwTransactionId: { type: String, default: '' },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'UGX' },
  phoneNumber: { type: String, default: '' },
  network: { type: String, default: 'AIRTEL' }, // AIRTEL | MTN
  purpose: {
    type: String,
    enum: ['Savings', 'Shares', 'LoanRepayment'],
    default: 'Savings'
  },
  loanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Loan' },
  status: {
    type: String,
    enum: ['Pending', 'Successful', 'Failed'],
    default: 'Pending'
  },
  provider: { type: String, default: 'Flutterwave' },
  paymentLink: { type: String, default: '' },
  sandboxMode: { type: Boolean, default: false },
  settled: { type: Boolean, default: false },
  notes: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  completedAt: { type: Date }
});

export default mongoose.model('PaymentTransaction', paymentTransactionSchema);

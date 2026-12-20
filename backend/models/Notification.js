import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipientId: { type: String, required: true }, // Member ObjectId string or 'admin'
  recipientName: { type: String, default: '' },
  recipientPhone: { type: String, default: '' },
  type: {
    type: String,
    enum: [
      'DepositReceipt',
      'RepaymentReceipt',
      'InstallmentReminder',
      'SavingsReminder',
      'LoanStatus',
      'GuarantorRequest',
      'System'
    ],
    default: 'System'
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  read: { type: Boolean, default: false },
  dedupeKey: { type: String, default: '' },
  channels: {
    inApp: { type: Boolean, default: true },
    sms: { type: String, default: 'queued' }, // 'sent' | 'queued' | 'skipped' | 'failed'
    whatsapp: { type: String, default: 'queued' },
    push: { type: String, default: 'sent' }
  },
  whatsappLink: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

notificationSchema.index({ recipientId: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);

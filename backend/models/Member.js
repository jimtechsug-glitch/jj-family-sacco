import mongoose from 'mongoose';

const nextOfKinSchema = new mongoose.Schema({
  fullName: { type: String, default: '' },
  relationship: { type: String, default: '' },
  phoneNumber: { type: String, default: '' },
  nationalId: { type: String, default: '' },
  address: { type: String, default: '' }
}, { _id: false });

const memberSchema = new mongoose.Schema({
  name: { type: String, required: true },
  username: { type: String, required: true, unique: true },
  role: { type: String, enum: ['Admin', 'Member', 'Chairman', 'Treasurer', 'Secretary'], default: 'Member' },
  phoneNumber: { type: String, default: '' },
  joinedDate: { type: Date, default: Date.now },
  password: { type: String, default: '1234' }, // Default password for members
  shares: { type: Number, default: 0 },
  shareCapital: { type: Number, default: 0 },
  nationalId: { type: String, default: '' },
  dateOfBirth: { type: String, default: '' },
  address: { type: String, default: '' },
  occupation: { type: String, default: '' },
  passportPhoto: { type: String, default: '' },
  nextOfKin: { type: nextOfKinSchema, default: () => ({}) },
  kycStatus: { type: String, enum: ['Incomplete', 'Submitted', 'Verified'], default: 'Incomplete' },
  membershipStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Approved' }
});

export default mongoose.model('Member', memberSchema);

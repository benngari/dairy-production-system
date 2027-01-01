const mongoose = require('mongoose');

// Raw milk that went bad (usually the whole tank for the day). Recorded as a
// loss of litres x the raw-milk price: nothing was produced, so there is no
// revenue to offset it and the Dashboard profit goes down by this amount.
const milkSpoilageSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  litres: { type: Number, required: true, min: 0.01 },
  costPerLitre: { type: Number, required: true }, // raw-milk price when recorded (kept, so history never changes)
  totalLoss: { type: Number, required: true },    // litres x costPerLitre
  notes: { type: String, default: '' },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  recordedByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('MilkSpoilage', milkSpoilageSchema);

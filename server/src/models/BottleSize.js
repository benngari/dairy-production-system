const mongoose = require('mongoose');

// What sizes exist and how big each is. `unit` says which kind of product the
// size is for: 'L' = litre sizes (500ml, 1L...), 'kg' = weight sizes (250g,
// 1kg...) used by Butter and Ghee. For a weight size, `litres` holds the size
// in KILOGRAMS (250g = 0.25).
//
// isActive (not a hard delete): old records using a deactivated size keep
// working, it just disappears from dropdowns for new records.
const bottleSizeSchema = new mongoose.Schema({
  label: { type: String, required: true, unique: true, trim: true }, // e.g. '1.5L' or '250g'
  litres: { type: Number, required: true },                          // e.g. 1.5, or 0.25 for 250g
  unit: { type: String, enum: ['L', 'kg'], default: 'L' },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('BottleSize', bottleSizeSchema);
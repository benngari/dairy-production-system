const mongoose = require('mongoose');

// Single source of truth for what bottle sizes exist and their litre
// value. Replaces the old pattern of hardcoding ['500ml','1L','2L','3L','5L']
// in ~6 different files (Packaging.jsx, ProductionCalculator.jsx,
// Settings.jsx, DailyStock model enum, productionConstants.js). Adding a
// new size (e.g. 1.5L) is now an Administrator action via Settings, not a
// code change + deploy.
//
// isActive (not a hard delete) mirrors how the app already treats other
// entities with historical dependencies (Production batches are never
// truly erasable, DailyStock/Ingredient/Packaging use soft-delete) — old
// Production/DailyStock/Packaging records referencing a deactivated size
// keep working, it just disappears from dropdowns for new records.
const bottleSizeSchema = new mongoose.Schema({
  label: { type: String, required: true, unique: true, trim: true }, // e.g. '1.5L'
  litres: { type: Number, required: true },                          // e.g. 1.5
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('BottleSize', bottleSizeSchema);
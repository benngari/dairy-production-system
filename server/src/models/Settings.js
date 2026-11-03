const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
  companyName: { type: String, default: 'Dairy Co.' },
  address: String,
  phone: String,
  email: String,
  currency: { type: String, default: 'KSh' },
  unitSystem: { type: String, enum: ['metric', 'imperial'], default: 'metric' },
  theme: { type: String, enum: ['light', 'dark'], default: 'light' },
  labourCostPerHour: { type: Number, default: 20 },
  labourCostPerBatch: { type: Number, default: 335 },
  consumablesMarkup: { type: Number, default: 5 },
  cultureCostPerSachet: { type: Number, default: 0 },
    // Changed from fixed per-size sub-fields ('500ml','1L','2L','3L','5L') to
  // Mixed (arbitrary-key objects) per product. A fixed-key schema meant
  // every new bottle size (e.g. 1.5L) needed a model change + deploy;
  // Mixed accepts any size label BottleSize defines, with no schema change
  // ever again. Chose Mixed over Mongoose's Map type after testing — Map
  // has a real quirk where Object.assign()'ing sibling Map paths in the
  // same nested object silently drops values on some of them (reproduced
  // in testing). Mixed behaves like a plain object end-to-end (reads,
  // Object.assign in updateSettings, and JSON output all work exactly like
  // the old fixed-key version) so the frontend needs zero changes.
  sellingPrices: {
    yoghurt: { type: mongoose.Schema.Types.Mixed, default: { '500ml': 85, '1L': 160, '3L': 450, '5L': 700 } },
    mala: { type: mongoose.Schema.Types.Mixed, default: { '1L': 130, '3L': 350, '5L': 550 } },
    kefir: { type: mongoose.Schema.Types.Mixed, default: {} },
    butter: { type: mongoose.Schema.Types.Mixed, default: {} },
    ghee: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Settings', settingsSchema);
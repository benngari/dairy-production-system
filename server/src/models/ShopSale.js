const mongoose = require('mongoose');

// One line of a shop sale (a customer buying 3 x 1L Yoghurt is one line).
// Lines recorded together share a saleGroup. unitPrice is the shop price at the
// time of sale and is kept, so changing prices later never rewrites history.
const shopSaleSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  saleGroup: { type: mongoose.Schema.Types.ObjectId, index: true },
  productType: { type: String, required: true },
  size: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },   // number of bottles / packs
  unit: { type: String, enum: ['L', 'kg'], default: 'L' },
  amount: { type: Number, required: true },             // litres or kg sold (quantity x size)
  unitPrice: { type: Number, required: true },
  total: { type: Number, required: true },              // quantity x unitPrice
  soldBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  soldByName: { type: String, default: '' }
}, { timestamps: true });

shopSaleSchema.index({ date: -1 });

module.exports = mongoose.model('ShopSale', shopSaleSchema);

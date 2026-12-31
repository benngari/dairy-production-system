const mongoose = require('mongoose');

// The shop's selling prices (separate from the factory prices in Settings).
// Stored as a flat list rather than a nested object, so a size label like
// "1.5L" is never used as a database key.
const shopPriceListSchema = new mongoose.Schema({
  entries: [{
    _id: false,
    productType: { type: String, required: true },
    size: { type: String, required: true },
    price: { type: Number, required: true, min: 0 }
  }]
}, { timestamps: true });

module.exports = mongoose.model('ShopPriceList', shopPriceListSchema);

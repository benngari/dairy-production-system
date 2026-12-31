const mongoose = require('mongoose');
const ShopSale = require('../models/ShopSale');
const ShopPriceList = require('../models/ShopPriceList');
const BottleSize = require('../models/BottleSize');
const { logAction } = require('../utils/auditLog');
const { PRODUCT_TYPES } = require('../config/productionConstants');
const { unitOfProduct } = require('../config/productUnits');

const STAFF = ['Administrator', 'Manager'];
const isStaff = (req) => STAFF.includes(req.user.role);
const round2 = (n) => Math.round(n * 100) / 100;
const dayText = (d) => new Date(d).toUTCString().slice(0, 16);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

async function getPriceMap() {
  const doc = await ShopPriceList.findOne();
  const map = {};
  (doc?.entries || []).forEach(e => { map[`${e.productType}|${e.size}`] = e.price; });
  return map;
}
const priceOf = (map, productType, size) => {
  const p = map[`${productType}|${size}`];
  return p > 0 ? p : null;
};

// GET /api/shop/info — every product with its sizes and the shop price of each
// (price is null until a manager sets it). Used by the sale form and the price editor.
exports.getShopInfo = async (req, res) => {
  try {
    const sizes = await BottleSize.find({ isActive: true }).sort({ sortOrder: 1, litres: 1 });
    const prices = await getPriceMap();
    const products = PRODUCT_TYPES.map(productType => {
      const unit = unitOfProduct(productType);
      return {
        productType,
        unit,
        sizes: sizes
          .filter(s => (s.unit || 'L') === unit)
          .map(s => ({ label: s.label, amount: s.litres, price: priceOf(prices, productType, s.label) }))
      };
    });
    res.json({ products });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/shop/sales/today — today's sales. A shop attendant only ever sees
// their own; staff see everyone's.
exports.getTodaySales = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const filter = { date: { $gte: today, $lt: tomorrow } };
    if (!isStaff(req)) filter.soldBy = req.user.id;

    const sales = await ShopSale.find(filter).sort({ createdAt: -1 });
    const total = round2(sales.reduce((sum, s) => sum + s.total, 0));
    res.json({ sales, total });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/shop/sales  { items: [{ productType, size, quantity }], date?: 'YYYY-MM-DD' }
// The price always comes from the shop price list, never from the request.
exports.createSales = async (req, res) => {
  try {
    const { items, date } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Add at least one item to the sale' });
    }
    if (items.length > 50) {
      return res.status(400).json({ message: 'Too many items in one sale' });
    }

    // Only a manager or administrator can record a sale for another day.
    let saleDate = new Date();
    if (date) {
      if (!isStaff(req)) {
        return res.status(403).json({ message: 'Only a manager or administrator can set the sale date' });
      }
      const parsed = new Date(date);
      if (!isDay(date) || isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        return res.status(400).json({ message: 'Invalid date' });
      }
      if (parsed.getTime() > Date.now()) {
        return res.status(400).json({ message: 'Sale date cannot be in the future' });
      }
      saleDate = parsed;
    }

    const sizes = await BottleSize.find({ isActive: true });
    const sizeMap = Object.fromEntries(sizes.map(s => [s.label, s]));
    const prices = await getPriceMap();

    // Check every item first so a bad one never leaves a half-recorded sale.
    const saleGroup = new mongoose.Types.ObjectId();
    const lines = [];
    for (const item of items) {
      const { productType, size } = item;
      const quantity = Number(item.quantity);
      if (!PRODUCT_TYPES.includes(productType)) {
        return res.status(400).json({ message: `Unknown product: ${productType}` });
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ message: 'Quantity must be a whole number, 1 or more' });
      }
      const unit = unitOfProduct(productType);
      const sizeDoc = sizeMap[size];
      if (!sizeDoc || (sizeDoc.unit || 'L') !== unit) {
        return res.status(400).json({ message: `${size} is not a valid size for ${productType}` });
      }
      const unitPrice = priceOf(prices, productType, size);
      if (!unitPrice) {
        return res.status(400).json({ message: `No shop price has been set for ${productType} ${size}` });
      }
      lines.push({
        date: saleDate, saleGroup, productType, size, quantity, unit,
        amount: round2(quantity * sizeDoc.litres),
        unitPrice,
        total: round2(quantity * unitPrice),
        soldBy: req.user.id,
        soldByName: req.user.name || req.user.email || ''
      });
    }

    const saved = await ShopSale.insertMany(lines);
    const total = round2(lines.reduce((sum, l) => sum + l.total, 0));

    await logAction(req, {
      action: 'create',
      entityType: 'ShopSale',
      entityId: saleGroup,
      entityLabel: `Shop sale - ${lines.length} item(s) (${dayText(saleDate)})`,
      details: `Total: KSh ${total.toFixed(2)}`
    });

    res.status(201).json({ saleGroup, total, lines: saved });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// DELETE /api/shop/sales/:id — Administrator / Manager only
exports.deleteSale = async (req, res) => {
  try {
    const sale = await ShopSale.findById(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Sale not found' });
    await ShopSale.findByIdAndDelete(req.params.id);
    await logAction(req, {
      action: 'delete',
      entityType: 'ShopSale',
      entityId: sale._id,
      entityLabel: `Shop sale removed - ${sale.productType} ${sale.size} x${sale.quantity} (${dayText(sale.date)})`,
      details: `KSh ${sale.total.toFixed(2)}`
    });
    res.json({ message: 'Sale deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PUT /api/shop/prices  { prices: [{ productType, size, price }] } — Administrator / Manager only.
// Replaces the whole list. A blank or 0 price means "not for sale yet".
exports.updatePrices = async (req, res) => {
  try {
    const incoming = req.body.prices;
    if (!Array.isArray(incoming)) {
      return res.status(400).json({ message: 'prices must be a list' });
    }
    const entries = [];
    for (const e of incoming) {
      if (!PRODUCT_TYPES.includes(e.productType) || !e.size || typeof e.size !== 'string') {
        return res.status(400).json({ message: 'Invalid product or size in the price list' });
      }
      const price = Number(e.price);
      if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ message: `Invalid price for ${e.productType} ${e.size}` });
      }
      if (price > 0) entries.push({ productType: e.productType, size: e.size, price });
    }

    const doc = (await ShopPriceList.findOne()) || new ShopPriceList();
    doc.entries = entries;
    await doc.save();

    await logAction(req, {
      action: 'update',
      entityType: 'ShopPrices',
      entityId: doc._id,
      entityLabel: 'Shop price list',
      details: `${entries.length} price(s) set`
    });
    res.json({ message: 'Shop prices saved', count: entries.length });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/shop/reports/history?startDate&endDate — Administrator / Manager only
exports.getHistoryReport = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const filter = {};
    if (isDay(startDate) && isDay(endDate)) {
      const from = new Date(startDate);
      const to = new Date(`${endDate}T23:59:59.999Z`); // the whole end day counts
      if (!isNaN(from.getTime()) && !isNaN(to.getTime())) filter.date = { $gte: from, $lte: to };
    }
    const sales = await ShopSale.find(filter).sort({ date: -1, createdAt: -1 }).limit(2000);
    res.json(sales);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/shop/reports/summary?period=daily|weekly|monthly — Administrator / Manager only
exports.getSummaryReport = async (req, res) => {
  try {
    const formatMap = { daily: '%Y-%m-%d', weekly: '%Y-%U', monthly: '%Y-%m' };
    const format = formatMap[req.query.period] || formatMap.daily;
    const rows = await ShopSale.aggregate([
      { $group: {
          _id: { period: { $dateToString: { format, date: '$date' } }, productType: '$productType' },
          items: { $sum: '$quantity' },
          amount: { $sum: '$amount' },
          total: { $sum: '$total' }
        }
      },
      { $sort: { '_id.period': -1, '_id.productType': 1 } }
    ]);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/shop/dashboard — Administrator / Manager only
exports.getShopDashboard = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const fourteenDaysAgo = new Date(today);
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 13);

    const byProduct = (match) => ShopSale.aggregate([
      ...(match ? [{ $match: match }] : []),
      { $group: { _id: '$productType', items: { $sum: '$quantity' }, amount: { $sum: '$amount' }, total: { $sum: '$total' } } },
      { $sort: { total: -1 } }
    ]);

    const [todayByProduct, allByProduct, daily, recent, todayGroups] = await Promise.all([
      byProduct({ date: { $gte: today, $lt: tomorrow } }),
      byProduct(null),
      ShopSale.aggregate([
        { $match: { date: { $gte: fourteenDaysAgo } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, total: { $sum: '$total' } } },
        { $sort: { _id: 1 } }
      ]),
      ShopSale.find().sort({ date: -1, createdAt: -1 }).limit(8),
      ShopSale.distinct('saleGroup', { date: { $gte: today, $lt: tomorrow } })
    ]);

    const sum = (arr, field) => arr.reduce((s, x) => s + (x[field] || 0), 0);
    res.json({
      today: {
        revenue: round2(sum(todayByProduct, 'total')),
        items: sum(todayByProduct, 'items'),
        transactions: todayGroups.length,
        byProduct: todayByProduct
      },
      allTime: {
        revenue: round2(sum(allByProduct, 'total')),
        items: sum(allByProduct, 'items'),
        byProduct: allByProduct
      },
      daily,
      recent
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

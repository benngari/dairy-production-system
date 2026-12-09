const DailyStock = require('../models/DailyStock');
const Settings = require('../models/Settings');
const BottleSize = require('../models/BottleSize');
const { logAction } = require('../utils/auditLog');
const { PRODUCT_TYPES } = require('../config/productionConstants');
const { unitOfProduct } = require('../config/productUnits');

const PRODUCTS = PRODUCT_TYPES;

function normalizeDate(dateStr) {
  const d = dateStr ? new Date(dateStr) : new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// Keeps the day-to-day chain consistent: a day's opening stock must equal the
// previous day's closing stock. Opening stock is only copied from the previous
// day when a day's row is first created, so when you fill in a day LATE (e.g.
// yesterday's figures entered today) the days after it still hold the old
// opening stock. This pushes the new closing stock forward through every later
// day that already has a row for the same product + size, recalculating their
// Sold and Revenue. It stops as soon as a later day already lines up.
// Returns the later days it changed.
async function carryForward(record) {
  const changed = [];
  let prev = record;
  for (;;) {
    const next = await DailyStock.findOne({
      productType: prev.productType,
      size: prev.size,
      date: { $gt: prev.date },
      isDeleted: { $ne: true }
    }).sort({ date: 1 });

    if (!next || next.openingStock === prev.closingStock) break;

    next.openingStock = prev.closingStock;
    next.soldQuantity = next.openingStock + next.addedStock - (next.spoiledQuantity || 0) - next.closingStock;
    next.revenue = next.soldQuantity * next.unitPrice;
    next.updatedAt = new Date();
    await next.save();

    changed.push(next);
    prev = next;
  }
  return changed;
}

// GET /api/daily-stock?date=YYYY-MM-DD
exports.getDailyStock = async (req, res) => {
  try {
    const date = normalizeDate(req.query.date);
    const today = normalizeDate();
    const isToday = date.getTime() === today.getTime();
    const settings = (await Settings.findOne()) || {};
    const activeSizes = await BottleSize.find({ isActive: true }).sort({ sortOrder: 1, litres: 1 });
    const sizeOrder = activeSizes.map(s => s.label);

    const rows = [];
    for (const productType of PRODUCTS) {
      // Litre products get litre sizes; weight products (Butter, Ghee) get weight sizes.
      const unit = unitOfProduct(productType);
      const sizes = activeSizes.filter(s => (s.unit || 'L') === unit).map(s => s.label);

      for (const size of sizes) {
        let record = await DailyStock.findOne({ date, productType, size, isDeleted: { $ne: true } });
        const priceTable = settings.sellingPrices?.[productType.toLowerCase()];
        const currentPrice = priceTable?.[size] || 0;

        if (!record) {
          const previous = await DailyStock.findOne({
            productType, size, date: { $lt: date }, isDeleted: { $ne: true }
          }).sort({ date: -1 });

          const openingStock = previous ? previous.closingStock : 0;

          record = await DailyStock.create({
            date, productType, size,
            openingStock,
            addedStock: 0,
            closingStock: openingStock,
            soldQuantity: 0,
            unitPrice: currentPrice,
            revenue: 0,
            recordedBy: req.user.id
          });
        } else if (isToday && record.unitPrice !== currentPrice) {
          record.unitPrice = currentPrice;
          record.revenue = record.soldQuantity * currentPrice;
          await record.save();
        }
        rows.push(record);
      }
    }

    rows.sort((a, b) => {
      if (a.productType !== b.productType) return a.productType.localeCompare(b.productType);
      return sizeOrder.indexOf(a.size) - sizeOrder.indexOf(b.size);
    });

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PUT /api/daily-stock/:id
exports.updateDailyStock = async (req, res) => {
  try {
    const { addedStock, closingStock, spoiledQuantity } = req.body;
    const record = await DailyStock.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Daily stock record not found' });

    if (spoiledQuantity !== undefined && !(Number(spoiledQuantity) >= 0)) {
      return res.status(400).json({ message: 'Spoiled quantity cannot be negative' });
    }

    record.addedStock = addedStock ?? record.addedStock;
    record.closingStock = closingStock ?? record.closingStock;
    record.spoiledQuantity = spoiledQuantity !== undefined ? Number(spoiledQuantity) : (record.spoiledQuantity || 0);
    // Everything that left the shelf was either sold or spoiled:
    // opening + added = sold + spoiled + closing
    record.soldQuantity = record.openingStock + record.addedStock - record.spoiledQuantity - record.closingStock;
    record.revenue = record.soldQuantity * record.unitPrice;
    record.updatedAt = new Date();
    await record.save();

    // If this was a late entry for an earlier day, fix the days after it.
    const carried = await carryForward(record);

    await logAction(req, {
      action: 'update',
      entityType: 'DailyStock',
      entityId: record._id,
      entityLabel: `${record.productType} ${record.size} - ${record.date.toDateString()}`,
      details: `Sold: ${record.soldQuantity}, Revenue: KSh ${record.revenue.toFixed(2)}` +
        (record.spoiledQuantity > 0 ? `, Spoiled: ${record.spoiledQuantity}` : '') +
        (carried.length ? ` | Opening stock carried forward to ${carried.length} later day(s)` : '')
    });

    res.json({ ...record.toObject(), carriedForward: carried.map(d => d.date) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// DELETE /api/daily-stock/:id — Administrator only, soft delete
exports.deleteDailyStock = async (req, res) => {
  try {
    const record = await DailyStock.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Daily stock record not found' });
    record.isDeleted = true;
    record.deletedAt = new Date();
    record.deletedBy = req.user.id;
    await record.save();
    await logAction(req, {
      action: 'delete',
      entityType: 'DailyStock',
      entityId: record._id,
      entityLabel: `${record.productType} ${record.size} - ${record.date.toDateString()}`
    });
    res.json({ message: 'Daily stock entry moved to trash' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/daily-stock/trash — Administrator only
exports.getDeletedDailyStock = async (req, res) => {
  try {
    const items = await DailyStock.find({ isDeleted: true }).populate('deletedBy', 'name').sort({ deletedAt: -1 });
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PATCH /api/daily-stock/:id/restore — Administrator only
exports.restoreDailyStock = async (req, res) => {
  try {
    const record = await DailyStock.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Daily stock record not found' });
    record.isDeleted = false;
    record.deletedAt = undefined;
    record.deletedBy = undefined;
    await record.save();
    await logAction(req, {
      action: 'restore',
      entityType: 'DailyStock',
      entityId: record._id,
      entityLabel: `${record.productType} ${record.size} - ${record.date.toDateString()}`
    });
    res.json(record);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// DELETE /api/daily-stock/:id/permanent — Administrator only, irreversible
exports.permanentlyDeleteDailyStock = async (req, res) => {
  try {
    const record = await DailyStock.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Daily stock record not found' });
    await logAction(req, {
      action: 'permanent_delete',
      entityType: 'DailyStock',
      entityId: record._id,
      entityLabel: `${record.productType} ${record.size} - ${record.date.toDateString()}`
    });
    await DailyStock.findByIdAndDelete(req.params.id);
    res.json({ message: 'Daily stock entry permanently deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/daily-stock/history?startDate&endDate&productType&size
exports.getDailyStockHistory = async (req, res) => {
  try {
    const { startDate, endDate, productType, size } = req.query;
    const filter = { isDeleted: { $ne: true } };
    if (startDate && endDate) {
      filter.date = { $gte: normalizeDate(startDate), $lte: normalizeDate(endDate) };
    }
    if (productType) filter.productType = productType;
    if (size) filter.size = size;

    const records = await DailyStock.find(filter).sort({ date: -1, productType: 1 });
    res.json(records);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/daily-stock/summary?startDate&endDate
exports.getDailyStockSummary = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const filter = { isDeleted: { $ne: true } };
    if (startDate && endDate) {
      filter.date = { $gte: normalizeDate(startDate), $lte: normalizeDate(endDate) };
    }

    const summary = await DailyStock.aggregate([
      { $match: filter },
      { $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          totalSold: { $sum: '$soldQuantity' },
          totalRevenue: { $sum: '$revenue' }
        }
      },
      { $sort: { _id: -1 } }
    ]);

    res.json(summary);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
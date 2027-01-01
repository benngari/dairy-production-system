const MilkSpoilage = require('../models/MilkSpoilage');
const { logAction } = require('../utils/auditLog');
const { MILK_COST_PER_LITRE } = require('../config/productionConstants');

const round2 = (n) => Math.round(n * 100) / 100;
const dayText = (d) => new Date(d).toUTCString().slice(0, 16);

// GET /api/spoilage — recent records + the raw-milk price used for new ones
exports.getSpoilage = async (req, res) => {
  try {
    const entries = await MilkSpoilage.find().sort({ date: -1, createdAt: -1 }).limit(60);
    res.json({ costPerLitre: MILK_COST_PER_LITRE, entries });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/spoilage  { litres, date?: 'YYYY-MM-DD', notes? }
exports.createSpoilage = async (req, res) => {
  try {
    const litres = parseFloat(req.body.litres);
    if (!(litres > 0)) {
      return res.status(400).json({ message: 'Enter the litres of milk that spoilt' });
    }

    let date = new Date();
    const { date: dateStr, notes } = req.body;
    if (dateStr) {
      const parsed = new Date(dateStr);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
        return res.status(400).json({ message: 'Invalid date' });
      }
      if (parsed.getTime() > Date.now()) {
        return res.status(400).json({ message: 'Date cannot be in the future' });
      }
      date = parsed;
    }

    const costPerLitre = MILK_COST_PER_LITRE;
    const totalLoss = round2(litres * costPerLitre);

    const entry = await MilkSpoilage.create({
      date, litres, costPerLitre, totalLoss,
      notes: (notes || '').trim(),
      recordedBy: req.user.id,
      recordedByName: req.user.name || req.user.email || ''
    });

    await logAction(req, {
      action: 'create',
      entityType: 'MilkSpoilage',
      entityId: entry._id,
      entityLabel: `Spoilt milk - ${litres}L (${dayText(date)})`,
      details: `Loss: KSh ${totalLoss.toFixed(2)} at KSh ${costPerLitre}/L`
    });

    res.status(201).json(entry);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// DELETE /api/spoilage/:id — Administrator only
exports.deleteSpoilage = async (req, res) => {
  try {
    const entry = await MilkSpoilage.findById(req.params.id);
    if (!entry) return res.status(404).json({ message: 'Record not found' });
    await MilkSpoilage.findByIdAndDelete(req.params.id);
    await logAction(req, {
      action: 'delete',
      entityType: 'MilkSpoilage',
      entityId: entry._id,
      entityLabel: `Spoilt milk - ${entry.litres}L (${dayText(entry.date)})`,
      details: `Loss removed: KSh ${entry.totalLoss.toFixed(2)}`
    });
    res.json({ message: 'Record deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

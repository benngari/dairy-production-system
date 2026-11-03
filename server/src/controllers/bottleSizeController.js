const BottleSize = require('../models/BottleSize');
const { logAction } = require('../utils/auditLog');

// Older sizes were saved before units existed; they are all litre sizes.
const withUnit = (size) => ({ ...size.toObject(), unit: size.unit || 'L' });

// GET /api/bottle-sizes  — everyone authenticated can read (dropdowns need it)
exports.getBottleSizes = async (req, res) => {
  try {
    const filter = req.query.all === 'true' ? {} : { isActive: true };
    const sizes = await BottleSize.find(filter).sort({ sortOrder: 1, litres: 1 });
    res.json(sizes.map(withUnit));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/bottle-sizes  — Administrator only
exports.createBottleSize = async (req, res) => {
  try {
    const { label, litres, sortOrder, unit } = req.body;
    const sizeUnit = unit || 'L';
    if (!['L', 'kg'].includes(sizeUnit)) {
      return res.status(400).json({ message: 'unit must be "L" or "kg"' });
    }
    if (!label || litres === undefined || litres === null) {
      return res.status(400).json({ message: 'label and size are required' });
    }
    if (litres <= 0) {
      return res.status(400).json({ message: 'size must be greater than 0' });
    }
    const existing = await BottleSize.findOne({ label: label.trim() });
    if (existing) {
      return res.status(400).json({ message: `Size "${label}" already exists` });
    }
    const size = await BottleSize.create({
      label: label.trim(),
      litres,
      unit: sizeUnit,
      sortOrder: sortOrder ?? litres
    });
    await logAction(req, { action: 'create', entityType: 'BottleSize', entityId: size._id, entityLabel: size.label });
    res.status(201).json(withUnit(size));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PUT /api/bottle-sizes/:id — Administrator only. (The unit of an existing
// size can't be changed: records already use it.)
exports.updateBottleSize = async (req, res) => {
  try {
    const size = await BottleSize.findById(req.params.id);
    if (!size) return res.status(404).json({ message: 'Bottle size not found' });

    const { litres, sortOrder, isActive } = req.body;
    if (litres !== undefined) {
      if (litres <= 0) return res.status(400).json({ message: 'size must be greater than 0' });
      size.litres = litres;
    }
    if (sortOrder !== undefined) size.sortOrder = sortOrder;
    if (isActive !== undefined) size.isActive = isActive;

    await size.save();
    await logAction(req, { action: 'update', entityType: 'BottleSize', entityId: size._id, entityLabel: size.label });
    res.json(withUnit(size));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// DELETE /api/bottle-sizes/:id — Administrator only. Deactivates rather than
// hard-deletes: existing Packaging/DailyStock/Production records already
// referencing this size (by label string) must keep working. It just stops
// appearing as an option for new records.
exports.deactivateBottleSize = async (req, res) => {
  try {
    const size = await BottleSize.findById(req.params.id);
    if (!size) return res.status(404).json({ message: 'Bottle size not found' });
    size.isActive = false;
    await size.save();
    await logAction(req, { action: 'update', entityType: 'BottleSize', entityId: size._id, entityLabel: `${size.label} (deactivated)` });
    res.json(withUnit(size));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
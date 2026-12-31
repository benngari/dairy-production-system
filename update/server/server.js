require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const morgan = require('morgan');

const authRoutes = require('./src/routes/auth');
const recipeRoutes = require('./src/routes/recipes');
const ingredientRoutes = require('./src/routes/ingredients');
const productionRoutes = require('./src/routes/production');
const packagingRoutes = require('./src/routes/packaging');
const reportRoutes = require('./src/routes/reports');
const dashboardRoutes = require('./src/routes/dashboard');
const settingsRoutes = require('./src/routes/settings');
const userRoutes = require('./src/routes/users');
const auditLogRoutes = require('./src/routes/auditLog');
const dailyStockRoutes = require('./src/routes/dailyStock');
const bottleSizeRoutes = require('./src/routes/bottleSizes');
const spoilageRoutes = require('./src/routes/milkSpoilage');
const shopRoutes = require('./src/routes/shop');
const BottleSize = require('./src/models/BottleSize');

const app = express();

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// One-time self-healing check: the dailyStocks collection originally had a
// plain unique index (date+productType+size) before Trash/soft-delete was
// added. That old index doesn't know about isDeleted, so it wrongly blocks
// creating a new row when an old soft-deleted row shares the same
// date/product/size — causing "Failed to load daily stock" errors. If we
// find that outdated index, drop it so Mongoose recreates the correct
// partial index (which only enforces uniqueness among non-deleted rows).
// Safe to run on every boot — it's a no-op once the index is already fixed.
async function fixDailyStockIndex() {
  try {
    const collection = mongoose.connection.collection('dailystocks');
    const indexes = await collection.indexes();
    const staleIndex = indexes.find(
      idx => idx.name === 'date_1_productType_1_size_1' && !idx.partialFilterExpression
    );
    if (staleIndex) {
      await collection.dropIndex(staleIndex.name);
      console.log('Dropped outdated dailystocks index — Mongoose will recreate it correctly.');
    }
  } catch (err) {
    // Non-fatal — e.g. collection doesn't exist yet on a brand-new database.
    console.log('dailystocks index check skipped:', err.message);
  }
}

// One-time seed: BottleSize used to be hardcoded as
// ['500ml','1L','2L','3L','5L'] in ~6 files. On first boot after this
// change, if the bottleSizes collection is empty, seed it with those same
// 5 sizes + their litre values so existing Packaging/DailyStock/Production
// data (all keyed by these label strings) keeps working exactly as before.
// Safe to run on every boot — no-op once seeded.
async function seedBottleSizes() {
  try {
    const count = await BottleSize.countDocuments();
    if (count === 0) {
      await BottleSize.insertMany([
        { label: '500ml', litres: 0.5, sortOrder: 1 },
        { label: '1L', litres: 1, sortOrder: 2 },
        { label: '2L', litres: 2, sortOrder: 3 },
        { label: '3L', litres: 3, sortOrder: 4 },
        { label: '5L', litres: 5, sortOrder: 5 }
      ]);
      console.log('Seeded default bottle sizes.');
    }
  } catch (err) {
    console.log('Bottle size seed check skipped:', err.message);
  }
}

mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(async () => {
  console.log('MongoDB connected');
  await fixDailyStockIndex();
  await seedBottleSizes();
})
.catch(err => console.error('MongoDB connection error:', err));

app.use('/api/auth', authRoutes);
app.use('/api/recipes', recipeRoutes);
app.use('/api/ingredients', ingredientRoutes);
app.use('/api/production', productionRoutes);
app.use('/api/packaging', packagingRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/users', userRoutes);
app.use('/api/audit-log', auditLogRoutes);
app.use('/api/daily-stock', dailyStockRoutes);
app.use('/api/bottle-sizes', bottleSizeRoutes);
app.use('/api/spoilage', spoilageRoutes);
app.use('/api/shop', shopRoutes);

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: err.message || 'Internal Server Error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
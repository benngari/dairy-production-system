const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  getShopInfo, getTodaySales, createSales, deleteSale,
  updatePrices, getHistoryReport, getSummaryReport, getShopDashboard
} = require('../controllers/shopController');

const staff = ['Administrator', 'Manager'];
const sellers = [...staff, 'Shop Attendant'];

// Anyone who sells in the shop
router.get('/info', protect, authorize(...sellers), getShopInfo);
router.get('/sales/today', protect, authorize(...sellers), getTodaySales);
router.post('/sales', protect, authorize(...sellers), createSales);

// Administrator / Manager only
router.delete('/sales/:id', protect, authorize(...staff), deleteSale);
router.put('/prices', protect, authorize(...staff), updatePrices);
router.get('/reports/history', protect, authorize(...staff), getHistoryReport);
router.get('/reports/summary', protect, authorize(...staff), getSummaryReport);
router.get('/dashboard', protect, authorize(...staff), getShopDashboard);

module.exports = router;

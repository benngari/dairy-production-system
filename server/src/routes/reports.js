const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  getProductionHistory,
  getSummaryReport,
  getIngredientUsage,
  getInventoryConsumption,
  exportPDF,
  exportExcel,
  createShareLink,
  getSharedReport
} = require('../controllers/reportController');

router.get('/production-history', protect, getProductionHistory);
router.get('/summary', protect, getSummaryReport);
router.get('/ingredient-usage', protect, getIngredientUsage);
router.get('/inventory-consumption', protect, getInventoryConsumption);
router.get('/export/pdf', protect, authorize('Administrator', 'Manager'), exportPDF);
router.get('/export/excel', protect, authorize('Administrator', 'Manager'), exportExcel);

// Same roles allowed to export can create a WhatsApp share link.
router.post('/share-link', protect, authorize('Administrator', 'Manager'), createShareLink);
// Deliberately NOT behind `protect` — the recipient on WhatsApp isn't
// logged in. The signed token itself (see getSharedReport) is the access
// control, not a session.
router.get('/shared/:token', getSharedReport);

module.exports = router;
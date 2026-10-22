const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  calculateProduction,
  createProduction,
  getProductions,
  getProductionById,
  checkStore,
  deleteProduction,
  updateProductionDate
} = require('../controllers/productionController');

router.post('/calculate', protect, calculateProduction);
router.post('/check-store', protect, checkStore);
router.route('/')
  .post(protect, authorize('Administrator', 'Manager', 'Production Operator'), createProduction)
  .get(protect, getProductions);

router.get('/:id', protect, getProductionById);
// Move a batch to another day (Administrator only, like deleting a batch).
router.patch('/:id/date', protect, authorize('Administrator'), updateProductionDate);
router.delete('/:id', protect, authorize('Administrator'), deleteProduction);

module.exports = router;
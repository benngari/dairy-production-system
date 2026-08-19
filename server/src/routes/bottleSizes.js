const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  getBottleSizes,
  createBottleSize,
  updateBottleSize,
  deactivateBottleSize
} = require('../controllers/bottleSizeController');

router.route('/')
  .get(protect, getBottleSizes)
  .post(protect, authorize('Administrator'), createBottleSize);

router.route('/:id')
  .put(protect, authorize('Administrator'), updateBottleSize)
  .delete(protect, authorize('Administrator'), deactivateBottleSize);

module.exports = router;
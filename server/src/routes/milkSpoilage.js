const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getSpoilage, createSpoilage, deleteSpoilage } = require('../controllers/milkSpoilageController');

const productionRoles = ['Administrator', 'Manager', 'Production Operator'];

router.route('/')
  .get(protect, authorize(...productionRoles), getSpoilage)
  .post(protect, authorize(...productionRoles), createSpoilage);

router.delete('/:id', protect, authorize('Administrator'), deleteSpoilage);

module.exports = router;

// Which products are sold by WEIGHT (kg) instead of volume (litres).
// Everything not listed here is measured in litres.
const WEIGHT_PRODUCTS = ['Butter', 'Ghee'];

const unitOfProduct = (productType) => (WEIGHT_PRODUCTS.includes(productType) ? 'kg' : 'L');

module.exports = { WEIGHT_PRODUCTS, unitOfProduct };
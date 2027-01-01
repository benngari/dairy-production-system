const jwt = require('jsonwebtoken');
const ProductionHistory = require('../models/ProductionHistory');
const Production = require('../models/Production');
const Ingredient = require('../models/Ingredient');
const Packaging = require('../models/Packaging');
const DailyStock = require('../models/DailyStock');
const ShopSale = require('../models/ShopSale');
const { PRODUCT_TYPES } = require('../config/productionConstants');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

exports.getProductionHistory = async (req, res) => {
  try {
    const { startDate, endDate, recipe } = req.query;
    let filter = {};
    if (startDate && endDate) {
      filter.date = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }
    if (recipe) filter.recipeName = recipe;
    const history = await ProductionHistory.find(filter).sort({ date: -1 });
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/reports/summary?period=daily|weekly|monthly
exports.getSummaryReport = async (req, res) => {
  try {
    const period = req.query.period || 'daily';
    const formatMap = { daily: '%Y-%m-%d', weekly: '%Y-%U', monthly: '%Y-%m' };
    const format = formatMap[period] || formatMap.daily;

    const summary = await Production.aggregate([
      { $match: { productType: { $in: PRODUCT_TYPES } } },
      { $group: {
          _id: { period: { $dateToString: { format, date: '$date' } }, productType: '$productType' },
          milkLitres: { $sum: '$milkLitres' },
          totalCost: { $sum: '$costBreakdown.totalBudgetCost' },
          totalRevenue: { $sum: '$revenue.totalRevenue' },
          totalProfit: { $sum: '$profit' },
          batches: { $sum: 1 }
        }
      },
      { $sort: { '_id.period': 1 } }
    ]);

    res.json(summary);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/reports/ingredient-usage
exports.getIngredientUsage = async (req, res) => {
  try {
    const usage = await Production.aggregate([
      { $unwind: '$ingredientsUsed' },
      { $group: {
          _id: '$ingredientsUsed.name',
          totalQuantity: { $sum: '$ingredientsUsed.quantity' },
          unit: { $first: '$ingredientsUsed.unit' }
        }
      },
      { $sort: { totalQuantity: -1 } }
    ]);
    res.json(usage);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/reports/inventory-consumption
exports.getInventoryConsumption = async (req, res) => {
  try {
    const ingredients = await Ingredient.find({ isDeleted: { $ne: true } });
    const ingredientConsumption = ingredients.map(ing => ({
      name: ing.name,
      unit: ing.unit,
      totalUsed: ing.transactions
        .filter(t => t.type === 'usage')
        .reduce((sum, t) => sum + Math.abs(t.quantity), 0)
    }));

    const packaging = await Packaging.find({ isDeleted: { $ne: true } });
    const packagingConsumption = packaging.map(pack => ({
      size: pack.size,
      totalUsed: pack.transactions
        .filter(t => t.type === 'usage')
        .reduce((sum, t) => sum + Math.abs(t.quantity), 0)
    }));

    res.json({ ingredients: ingredientConsumption, packaging: packagingConsumption });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// -------------------- Formatting helpers (PDF only) --------------------
// Month names are spelled out here instead of relying on the server's
// locale data, so the PDF looks identical wherever the server runs.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');

function fmtDate(v) {
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// For the 'YYYY-MM-DD' strings that come straight from the date filter —
// formatted from the text itself so no timezone can shift the day.
function fmtDateString(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(s);
}

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const fmtMoney = (v) => toNum(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNumber = (v) => toNum(v).toLocaleString('en-US', { maximumFractionDigits: 2 });

function rangeSubtitle(startDate, endDate) {
  return startDate && endDate
    ? `Period: ${fmtDateString(startDate)} to ${fmtDateString(endDate)}`
    : 'All dates';
}

// -------------------- Shared data fetchers for export --------------------
// Each returns { title, subtitle, columns, rows, pdf }:
//   columns / rows -> the FULL data, used as-is by the Excel export
//   pdf            -> how the PDF draws it: relative column widths (adding
//                     up to 1), alignment, number format, orientation, and
//                     which columns get a TOTAL row

async function getExportDataset(type, query) {
  const { startDate, endDate, period } = query;

  if (type === 'summary') {
    const formatMap = { daily: '%Y-%m-%d', weekly: '%Y-%U', monthly: '%Y-%m' };
    const format = formatMap[period] || formatMap.daily;
    const rows = await Production.aggregate([
      { $match: { productType: { $in: PRODUCT_TYPES } } },
      { $group: {
          _id: { period: { $dateToString: { format, date: '$date' } }, productType: '$productType' },
          milkLitres: { $sum: '$milkLitres' },
          totalCost: { $sum: '$costBreakdown.totalBudgetCost' },
          totalRevenue: { $sum: '$revenue.totalRevenue' },
          totalProfit: { $sum: '$profit' },
          batches: { $sum: 1 }
        }
      },
      { $sort: { '_id.period': 1 } }
    ]);
    const label = period ? period.charAt(0).toUpperCase() + period.slice(1) : 'Daily';
    return {
      title: `${label} Summary Report`,
      subtitle: `${label} totals by product  |  Amounts in KSh`,
      columns: [
        { header: 'Period', key: 'periodLabel', width: 15 },
        { header: 'Product', key: 'productType', width: 15 },
        { header: 'Batches', key: 'batches', width: 10 },
        { header: 'Milk (L)', key: 'milkLitres', width: 12 },
        { header: 'Cost', key: 'totalCost', width: 12 },
        { header: 'Revenue', key: 'totalRevenue', width: 12 },
        { header: 'Profit', key: 'totalProfit', width: 12 }
      ],
      rows: rows.map(r => ({
        periodLabel: r._id.period, productType: r._id.productType, batches: r.batches,
        milkLitres: (r.milkLitres || 0).toFixed(2), totalCost: (r.totalCost || 0).toFixed(2),
        totalRevenue: (r.totalRevenue || 0).toFixed(2), totalProfit: (r.totalProfit || 0).toFixed(2)
      })),
      pdf: {
        columns: [
          { key: 'periodLabel', header: 'Period', w: 0.16 },
          { key: 'productType', header: 'Product', w: 0.13 },
          { key: 'batches', header: 'Batches', w: 0.10, align: 'right', format: 'number' },
          { key: 'milkLitres', header: 'Milk (L)', w: 0.13, align: 'right', format: 'number' },
          { key: 'totalCost', header: 'Cost', w: 0.16, align: 'right', format: 'money' },
          { key: 'totalRevenue', header: 'Revenue', w: 0.16, align: 'right', format: 'money' },
          { key: 'totalProfit', header: 'Profit', w: 0.16, align: 'right', format: 'money' }
        ],
        totals: ['batches', 'milkLitres', 'totalCost', 'totalRevenue', 'totalProfit']
      }
    };
  }

  if (type === 'ingredient-usage') {
    const rows = await Production.aggregate([
      { $unwind: '$ingredientsUsed' },
      { $group: {
          _id: '$ingredientsUsed.name',
          totalQuantity: { $sum: '$ingredientsUsed.quantity' },
          unit: { $first: '$ingredientsUsed.unit' }
        }
      },
      { $sort: { totalQuantity: -1 } }
    ]);
    return {
      title: 'Ingredient Usage Report',
      subtitle: 'Total used across all recorded batches',
      columns: [
        { header: 'Ingredient', key: 'name', width: 25 },
        { header: 'Total Used', key: 'totalQuantity', width: 15 },
        { header: 'Unit', key: 'unit', width: 10 }
      ],
      rows: rows.map(r => ({ name: r._id, totalQuantity: (r.totalQuantity || 0).toFixed(2), unit: r.unit })),
      pdf: {
        columns: [
          { key: 'name', header: 'Ingredient', w: 0.55 },
          { key: 'totalQuantity', header: 'Total Used', w: 0.25, align: 'right', format: 'number' },
          { key: 'unit', header: 'Unit', w: 0.20 }
        ],
        totals: []
      }
    };
  }

  if (type === 'inventory-consumption') {
    const ingredients = await Ingredient.find({ isDeleted: { $ne: true } });
    const packaging = await Packaging.find({ isDeleted: { $ne: true } });
    const rows = [
      ...ingredients.map(ing => ({
        item: ing.name, unit: ing.unit,
        totalUsed: ing.transactions.filter(t => t.type === 'usage').reduce((sum, t) => sum + Math.abs(t.quantity), 0).toFixed(2)
      })),
      ...packaging.map(p => ({
        item: `${p.size} bottles`, unit: 'bottles',
        totalUsed: p.transactions.filter(t => t.type === 'usage').reduce((sum, t) => sum + Math.abs(t.quantity), 0).toFixed(2)
      }))
    ];
    return {
      title: 'Inventory Consumption Report',
      subtitle: 'Total ingredients and bottles used to date',
      columns: [
        { header: 'Item', key: 'item', width: 25 },
        { header: 'Unit', key: 'unit', width: 12 },
        { header: 'Total Used', key: 'totalUsed', width: 15 }
      ],
      rows,
      pdf: {
        columns: [
          { key: 'item', header: 'Item', w: 0.55 },
          { key: 'unit', header: 'Unit', w: 0.20 },
          { key: 'totalUsed', header: 'Total Used', w: 0.25, align: 'right', format: 'number' }
        ],
        totals: []
      }
    };
  }

  if (type === 'daily-stock') {
    const filter = { isDeleted: { $ne: true } };
    if (startDate && endDate) {
      filter.date = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }
    const rows = await DailyStock.find(filter).sort({ date: -1, productType: 1 });
    return {
      title: 'Daily Stock & Sales Report',
      subtitle: `${rangeSubtitle(startDate, endDate)}  |  Amounts in KSh`,
      columns: [
        { header: 'Date', key: 'dateLabel', width: 15 },
        { header: 'Product', key: 'productType', width: 12 },
        { header: 'Size', key: 'size', width: 10 },
        { header: 'Opening', key: 'openingStock', width: 10 },
        { header: 'Added', key: 'addedStock', width: 10 },
        { header: 'Closing', key: 'closingStock', width: 10 },
        { header: 'Sold', key: 'soldQuantity', width: 10 },
        { header: 'Spoiled', key: 'spoiledQuantity', width: 10 },
        { header: 'Revenue', key: 'revenue', width: 12 }
      ],
      rows: rows.map(r => ({
        dateLabel: r.date.toDateString(), dateRaw: r.date, productType: r.productType, size: r.size,
        openingStock: r.openingStock, addedStock: r.addedStock, closingStock: r.closingStock,
        soldQuantity: r.soldQuantity, spoiledQuantity: r.spoiledQuantity || 0, revenue: (r.revenue || 0).toFixed(2)
      })),
      pdf: {
        columns: [
          { key: 'dateRaw', header: 'Date', w: 0.14, format: 'date' },
          { key: 'productType', header: 'Product', w: 0.14 },
          { key: 'size', header: 'Size', w: 0.09 },
          { key: 'openingStock', header: 'Opening', w: 0.11, align: 'right', format: 'number' },
          { key: 'addedStock', header: 'Added', w: 0.10, align: 'right', format: 'number' },
          { key: 'closingStock', header: 'Closing', w: 0.11, align: 'right', format: 'number' },
          { key: 'soldQuantity', header: 'Sold', w: 0.09, align: 'right', format: 'number' },
          { key: 'spoiledQuantity', header: 'Spoiled', w: 0.08, align: 'right', format: 'number' },
          { key: 'revenue', header: 'Revenue', w: 0.14, align: 'right', format: 'money' }
        ],
        totals: ['addedStock', 'soldQuantity', 'spoiledQuantity', 'revenue']
      }
    };
  }

  if (type === 'shop-sales') {
    const filter = {};
    if (startDate && endDate) {
      filter.date = { $gte: new Date(startDate), $lte: new Date(`${endDate}T23:59:59.999Z`) };
    }
    const rows = await ShopSale.find(filter).sort({ date: -1, createdAt: -1 });
    return {
      title: 'Shop Sales Report',
      subtitle: `${rangeSubtitle(startDate, endDate)}  |  Amounts in KSh`,
      columns: [
        { header: 'Date', key: 'dateLabel', width: 15 },
        { header: 'Product', key: 'productType', width: 12 },
        { header: 'Size', key: 'size', width: 10 },
        { header: 'Quantity', key: 'quantity', width: 10 },
        { header: 'Amount', key: 'amount', width: 10 },
        { header: 'Unit', key: 'unit', width: 8 },
        { header: 'Price', key: 'unitPrice', width: 10 },
        { header: 'Total', key: 'total', width: 12 },
        { header: 'Sold by', key: 'soldByName', width: 20 }
      ],
      rows: rows.map(r => ({
        dateLabel: r.date.toDateString(), dateRaw: r.date, productType: r.productType, size: r.size,
        quantity: r.quantity, amount: r.amount, unit: r.unit, unitPrice: r.unitPrice, total: r.total,
        soldByName: r.soldByName || ''
      })),
      pdf: {
        layout: 'landscape',
        columns: [
          { key: 'dateRaw', header: 'Date', w: 0.11, format: 'date' },
          { key: 'productType', header: 'Product', w: 0.11 },
          { key: 'size', header: 'Size', w: 0.08 },
          { key: 'quantity', header: 'Quantity', w: 0.09, align: 'right', format: 'number' },
          { key: 'amount', header: 'Amount', w: 0.09, align: 'right', format: 'number' },
          { key: 'unit', header: 'Unit', w: 0.06 },
          { key: 'unitPrice', header: 'Price', w: 0.11, align: 'right', format: 'money' },
          { key: 'total', header: 'Total', w: 0.13, align: 'right', format: 'money' },
          { key: 'soldByName', header: 'Sold by', w: 0.22 }
        ],
        totals: ['quantity', 'total']
      }
    };
  }

  if (type === 'shop-summary') {
    const formatMap = { daily: '%Y-%m-%d', weekly: '%Y-%U', monthly: '%Y-%m' };
    const format = formatMap[period] || formatMap.daily;
    const rows = await ShopSale.aggregate([
      { $group: {
          _id: { period: { $dateToString: { format, date: '$date' } }, productType: '$productType' },
          items: { $sum: '$quantity' },
          amount: { $sum: '$amount' },
          total: { $sum: '$total' }
        }
      },
      { $sort: { '_id.period': -1, '_id.productType': 1 } }
    ]);
    const label = period ? period.charAt(0).toUpperCase() + period.slice(1) : 'Daily';
    return {
      title: `${label} Shop Summary`,
      subtitle: `${label} shop sales by product  |  Amounts in KSh`,
      columns: [
        { header: 'Period', key: 'periodLabel', width: 15 },
        { header: 'Product', key: 'productType', width: 15 },
        { header: 'Items sold', key: 'items', width: 12 },
        { header: 'Amount (L / kg)', key: 'amount', width: 16 },
        { header: 'Sales', key: 'total', width: 14 }
      ],
      rows: rows.map(r => ({
        periodLabel: r._id.period, productType: r._id.productType, items: r.items,
        amount: Math.round(r.amount * 100) / 100, total: Math.round(r.total * 100) / 100
      })),
      pdf: {
        columns: [
          { key: 'periodLabel', header: 'Period', w: 0.20 },
          { key: 'productType', header: 'Product', w: 0.20 },
          { key: 'items', header: 'Items sold', w: 0.15, align: 'right', format: 'number' },
          { key: 'amount', header: 'Amount (L / kg)', w: 0.20, align: 'right', format: 'number' },
          { key: 'total', header: 'Sales', w: 0.25, align: 'right', format: 'money' }
        ],
        totals: ['items', 'total']
      }
    };
  }
  // Default: production-history
  const filter = {};
  if (startDate && endDate) {
    filter.date = { $gte: new Date(startDate), $lte: new Date(endDate) };
  }
  const rows = await ProductionHistory.find(filter).sort({ date: -1 });
  return {
    title: 'Production Report',
    subtitle: `${rangeSubtitle(startDate, endDate)}  |  Amounts in KSh`,
    columns: [
      { header: 'Date', key: 'dateLabel', width: 20 },
      { header: 'Product', key: 'recipeName', width: 25 },
      { header: 'Milk Used (L)', key: 'milkUsed', width: 15 },
      { header: 'Output', key: 'output', width: 12 },
      { header: 'Cost', key: 'totalCost', width: 12 },
      { header: 'Revenue', key: 'revenue', width: 12 },
      { header: 'Profit', key: 'profit', width: 12 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'User', key: 'user', width: 20 }
    ],
    rows: rows.map(item => ({
      dateLabel: item.date.toDateString(), dateRaw: item.date, recipeName: item.recipeName, milkUsed: item.milkUsed,
      output: item.output, totalCost: item.totalCost ?? '', revenue: item.revenue ?? '',
      profit: item.profit ?? '', status: item.status, user: item.user
    })),
    // Same columns as the Excel export. Nine columns don't fit on a portrait
    // page, so this report prints in landscape.
    pdf: {
      layout: 'landscape',
      columns: [
        { key: 'dateRaw', header: 'Date', w: 0.10, format: 'date' },
        { key: 'recipeName', header: 'Product', w: 0.23 },
        { key: 'milkUsed', header: 'Milk Used (L)', w: 0.10, align: 'right', format: 'number' },
        { key: 'output', header: 'Output', w: 0.07, align: 'right', format: 'number' },
        { key: 'totalCost', header: 'Cost', w: 0.10, align: 'right', format: 'money' },
        { key: 'revenue', header: 'Revenue', w: 0.10, align: 'right', format: 'money' },
        { key: 'profit', header: 'Profit', w: 0.10, align: 'right', format: 'money' },
        { key: 'status', header: 'Status', w: 0.08 },
        { key: 'user', header: 'User', w: 0.12 }
      ],
      totals: ['milkUsed', 'output', 'totalCost', 'revenue', 'profit']
    }
  };
}

// -------------------- PDF renderer --------------------
// Draws a real table: shaded header repeated on every page, thin borders
// around every cell, alternating row shading, right-aligned numbers with
// thousands separators, wrapped text, a TOTAL row, and "Page X of Y".

const PDF_COLORS = {
  head: '#166534',
  headBorder: '#14532d',
  headText: '#ffffff',
  zebra: '#f5f5f4',
  border: '#d6d3d1',
  total: '#dcfce7',
  text: '#1c1917',
  muted: '#57534e',
  negative: '#b91c1c'
};
const PAD_X = 5;
const PAD_Y = 4;
const FONT_SIZE = 9;

function renderPDF(res, type, dataset) {
  const { title, subtitle, columns, rows } = dataset;
  const spec = dataset.pdf || {
    columns: columns.map(c => ({ key: c.key, header: c.header, w: 1 / columns.length })),
    totals: []
  };

  const doc = new PDFDocument({ size: 'A4', layout: spec.layout || 'portrait', margin: 36, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=${type}_report.pdf`);
  doc.pipe(res);

  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;

  // Column positions. The last column takes whatever is left so rounding
  // never leaves a gap before the right margin.
  let used = 0;
  const cols = spec.columns.map((c, i) => {
    const x = left + used;
    const w = i === spec.columns.length - 1 ? usable - used : Math.round(usable * c.w);
    used += w;
    return { ...c, x, w };
  });

  const formatValue = (col, v) => {
    if (col.format === 'money') return fmtMoney(v);
    if (col.format === 'number') return fmtNumber(v);
    if (col.format === 'date') return fmtDate(v);
    return String(v);
  };
  const formatCell = (col, row) => {
    const v = row[col.key];
    return v === null || v === undefined || v === '' ? '-' : formatValue(col, v);
  };

  const measure = (values, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT_SIZE);
    const tallest = Math.max(...values.map((t, i) => doc.heightOfString(t, { width: cols[i].w - PAD_X * 2 })));
    return tallest + PAD_Y * 2;
  };

  const drawRow = (y, h, values, opts = {}) => {
    const { bold = false, fill = null, textColor = PDF_COLORS.text, borderColor = PDF_COLORS.border, cellColors = [] } = opts;
    cols.forEach((c, i) => {
      doc.lineWidth(0.5).rect(c.x, y, c.w, h);
      if (fill) doc.fillAndStroke(fill, borderColor);
      else doc.strokeColor(borderColor).stroke();
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(FONT_SIZE)
        .fillColor(cellColors[i] || textColor)
        .text(values[i], c.x + PAD_X, y + PAD_Y, { width: c.w - PAD_X * 2, align: c.align || 'left' });
    });
  };

  // ---- Title block ----
  doc.font('Helvetica-Bold').fontSize(16).fillColor(PDF_COLORS.text)
    .text(title, left, doc.page.margins.top, { width: usable });
  const sub = [subtitle, `${rows.length} record${rows.length === 1 ? '' : 's'}`].filter(Boolean).join('  |  ');
  doc.font('Helvetica').fontSize(9).fillColor(PDF_COLORS.muted)
    .text(sub, left, doc.y + 2, { width: usable });
  let y = doc.y + 12;

  const drawHeader = () => {
    const values = cols.map(c => c.header);
    const h = measure(values, true);
    drawRow(y, h, values, { bold: true, fill: PDF_COLORS.head, textColor: PDF_COLORS.headText, borderColor: PDF_COLORS.headBorder });
    y += h;
  };
  const ensureSpace = (h) => {
    if (y + h > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      y = doc.page.margins.top;
      drawHeader(); // header repeats at the top of every page
    }
  };

  drawHeader();

  if (rows.length === 0) {
    const h = 30;
    doc.lineWidth(0.5).rect(left, y, usable, h).strokeColor(PDF_COLORS.border).stroke();
    doc.font('Helvetica').fontSize(10).fillColor(PDF_COLORS.muted)
      .text('No data available for this report.', left, y + 10, { width: usable, align: 'center' });
    y += h;
  } else {
    rows.forEach((row, idx) => {
      const values = cols.map(c => formatCell(c, row));
      const cellColors = cols.map(c =>
        c.format === 'money' && toNum(row[c.key]) < 0 ? PDF_COLORS.negative : null);
      const h = measure(values, false);
      ensureSpace(h);
      drawRow(y, h, values, { fill: idx % 2 ? PDF_COLORS.zebra : null, cellColors });
      y += h;
    });

    if (spec.totals && spec.totals.length) {
      const values = cols.map((c, i) => {
        if (i === 0) return 'TOTAL';
        if (!spec.totals.includes(c.key)) return '';
        return formatValue(c, rows.reduce((sum, r) => sum + toNum(r[c.key]), 0));
      });
      const cellColors = cols.map((c, i) =>
        i > 0 && c.format === 'money' && spec.totals.includes(c.key) &&
        rows.reduce((sum, r) => sum + toNum(r[c.key]), 0) < 0 ? PDF_COLORS.negative : null);
      const h = measure(values, true);
      ensureSpace(h);
      drawRow(y, h, values, { bold: true, fill: PDF_COLORS.total, cellColors });
      y += h;
    }
  }

  // ---- Footer on every page: generated time + "Page X of Y" ----
  const now = new Date();
  const stamp = `${fmtDate(now)} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // footer sits inside the bottom margin; stops pdfkit adding a blank page
    doc.font('Helvetica').fontSize(8).fillColor(PDF_COLORS.muted);
    doc.text(`Generated ${stamp}`, left, doc.page.height - 26, { width: usable / 2, align: 'left', lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, left + usable / 2, doc.page.height - 26, { width: usable / 2, align: 'right', lineBreak: false });
    doc.page.margins.bottom = savedBottom;
  }

  doc.end();
}

async function renderExcel(res, type, title, columns, rows) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(title.slice(0, 31)); // Excel sheet name limit
  worksheet.columns = columns;
  rows.forEach(row => worksheet.addRow(row));

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=${type}_report.xlsx`);
  await workbook.xlsx.write(res);
  res.end();
}

exports.exportPDF = async (req, res) => {
  try {
    const type = req.query.type || 'production-history';
    const dataset = await getExportDataset(type, req.query);
    renderPDF(res, type, dataset);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.exportExcel = async (req, res) => {
  try {
    const type = req.query.type || 'production-history';
    const { title, columns, rows } = await getExportDataset(type, req.query);
    await renderExcel(res, type, title, columns, rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// -------------------- WhatsApp share link (fallback) --------------------
// Used when a phone/browser refuses to attach a file to WhatsApp itself
// (phones are stricter about spreadsheets than PDFs). Returns a signed,
// 48h-expiring URL that regenerates the report fresh each time it's opened,
// so nothing is stored on disk (Render's free tier wipes the disk on restart).
// POST /api/reports/share-link  { type, format: 'pdf'|'excel', startDate?, endDate?, period? }
exports.createShareLink = async (req, res) => {
  try {
    const { type, format, startDate, endDate, period } = req.body;
    if (!['pdf', 'excel'].includes(format)) {
      return res.status(400).json({ message: 'format must be "pdf" or "excel"' });
    }
    const token = jwt.sign(
      { type: type || 'production-history', format, startDate, endDate, period },
      process.env.JWT_SECRET,
      { expiresIn: '48h' }
    );
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({ url: `${baseUrl}/api/reports/shared/${token}` });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/reports/shared/:token — PUBLIC (no login). The signed token is the
// access control: it says exactly which report to build and expires itself.
exports.getSharedReport = async (req, res) => {
  let payload;
  try {
    payload = jwt.verify(req.params.token, process.env.JWT_SECRET);
  } catch (error) {
    // tampered or expired — same message either way
    return res.status(400).json({ message: 'This share link is invalid or has expired.' });
  }
  try {
    const { type, format, startDate, endDate, period } = payload;
    const resolvedType = type || 'production-history';
    const dataset = await getExportDataset(resolvedType, { startDate, endDate, period });
    if (format === 'excel') {
      await renderExcel(res, resolvedType, dataset.title, dataset.columns, dataset.rows);
    } else {
      renderPDF(res, resolvedType, dataset);
    }
  } catch (error) {
    res.status(500).json({ message: 'Could not build this report right now. Please try again.' });
  }
};
import React, { useState, useEffect } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import Pagination, { usePagination } from '../components/Pagination';
import { todayString, prettyDay, relativeDay } from '../utils/dates';

const WEIGHT_PRODUCTS = ['Butter', 'Ghee'];
const unitOf = (productType) => (WEIGHT_PRODUCTS.includes(productType) ? 'kg' : 'L');
const money = (n) => `KSh ${(n || 0).toFixed(2)}`;

// ---------------------------------------------------------------- Record a sale
const RecordSale = ({ isStaff }) => {
  const [info, setInfo] = useState(null);
  const [todaySales, setTodaySales] = useState({ sales: [], total: 0 });
  const [productType, setProductType] = useState('');
  const [size, setSize] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [cart, setCart] = useState([]);
  const [saleDate, setSaleDate] = useState(() => todayString());
  const [saving, setSaving] = useState(false);
  const todayStr = todayString();

  const load = async () => {
    try {
      const [infoRes, todayRes] = await Promise.all([api.get('/shop/info'), api.get('/shop/sales/today')]);
      setInfo(infoRes.data);
      setTodaySales(todayRes.data);
    } catch (err) {
      toast.error('Could not load the shop');
    }
  };
  useEffect(() => { load(); }, []);

  // Only sizes that have a shop price can be sold.
  const sellable = (info?.products || [])
    .map(p => ({ ...p, sizes: p.sizes.filter(s => s.price) }))
    .filter(p => p.sizes.length > 0);
  const product = sellable.find(p => p.productType === productType);
  const chosenSize = product?.sizes.find(s => s.label === size);

  const addToCart = () => {
    const qty = Number(quantity);
    if (!product || !chosenSize) { toast.error('Choose a product and a size'); return; }
    if (!Number.isInteger(qty) || qty < 1) { toast.error('Quantity must be a whole number, 1 or more'); return; }
    setCart(prev => {
      const existing = prev.find(i => i.productType === productType && i.size === size);
      if (existing) return prev.map(i => (i === existing ? { ...i, quantity: i.quantity + qty } : i));
      return [...prev, { productType, size, quantity: qty, price: chosenSize.price, unit: product.unit, amount: chosenSize.amount }];
    });
    setQuantity('1');
  };

  const removeFromCart = (item) => setCart(prev => prev.filter(i => i !== item));
  const cartTotal = cart.reduce((sum, i) => sum + i.quantity * i.price, 0);

  const recordSale = async () => {
    if (cart.length === 0) { toast.error('Add at least one item'); return; }
    if (isStaff && !saleDate) { toast.error('Choose the sale date'); return; }
    setSaving(true);
    try {
      const res = await api.post('/shop/sales', {
        items: cart.map(i => ({ productType: i.productType, size: i.size, quantity: i.quantity })),
        date: isStaff && saleDate !== todayStr ? saleDate : undefined
      });
      toast.success(`Sale recorded: ${money(res.data.total)}`);
      setCart([]);
      setSaleDate(todayString());
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error recording sale');
    } finally {
      setSaving(false);
    }
  };

  const deleteLine = async (sale) => {
    if (!window.confirm(`Delete ${sale.productType} ${sale.size} x${sale.quantity} (${money(sale.total)})?`)) return;
    try {
      await api.delete(`/shop/sales/${sale._id}`);
      toast.success('Sale deleted');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting sale');
    }
  };

  if (!info) return <div>Loading...</div>;

  return (
    <div>
      <div className="bg-white p-4 rounded shadow mb-4">
        <h3 className="font-bold mb-3">Record a sale</h3>

        {sellable.length === 0 ? (
          <p className="text-sm text-gray-600">
            No shop prices have been set yet.
            {isStaff ? ' Set them in the Prices tab.' : ' Please ask the manager to set them.'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-sm font-medium">Product</label>
                <select
                  value={productType}
                  onChange={(e) => { setProductType(e.target.value); setSize(''); }}
                  className="border p-2 rounded w-full"
                >
                  <option value="">Choose...</option>
                  {sellable.map(p => <option key={p.productType} value={p.productType}>{p.productType}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium">Size</label>
                <select
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  disabled={!product}
                  className="border p-2 rounded w-full disabled:opacity-50"
                >
                  <option value="">Choose...</option>
                  {(product?.sizes || []).map(s => (
                    <option key={s.label} value={s.label}>{s.label} — {money(s.price)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium">Quantity</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="border p-2 rounded w-full"
                />
              </div>
              <button onClick={addToCart} className="bg-blue-600 text-white px-4 py-2 rounded">Add item</button>
            </div>
            {chosenSize && (
              <p className="text-xs text-gray-500 mt-2">
                {product.productType} {chosenSize.label}: {money(chosenSize.price)} each
                ({chosenSize.amount} {product.unit} per {product.unit === 'kg' ? 'pack' : 'bottle'})
              </p>
            )}

            {cart.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2">Item</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map(i => (
                      <tr key={`${i.productType}|${i.size}`} className="border-b">
                        <td className="py-1">{i.productType} {i.size}</td>
                        <td className="text-center">{i.quantity}</td>
                        <td className="text-center">{money(i.price)}</td>
                        <td className="text-center font-medium">{money(i.quantity * i.price)}</td>
                        <td className="text-center">
                          <button onClick={() => removeFromCart(i)} className="text-red-600 text-xs hover:underline">Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-right font-bold mt-2">Sale total: {money(cartTotal)}</p>
              </div>
            )}

            {isStaff && (
              <div className="mt-4">
                <label className="block text-sm font-medium">Sale date</label>
                <div className="flex flex-wrap items-center gap-3">
                  <input type="date" value={saleDate} max={todayStr} onChange={(e) => setSaleDate(e.target.value)} className="border p-2 rounded" />
                  {saleDate && <span className="text-sm text-gray-600">Recording for <strong>{prettyDay(saleDate)}</strong> ({relativeDay(saleDate)})</span>}
                </div>
                {saleDate && saleDate !== todayStr && (
                  <p className="mt-2 text-sm bg-amber-50 border-2 border-amber-400 rounded p-2">
                    This is not today. The sale will be recorded for <strong>{prettyDay(saleDate)}</strong>.
                  </p>
                )}
              </div>
            )}

            <button
              onClick={recordSale}
              disabled={saving || cart.length === 0}
              className="mt-4 bg-green-600 text-white px-4 py-2 rounded disabled:opacity-50"
            >
              {saving ? 'Saving...' : `Record Sale${cart.length ? ` (${money(cartTotal)})` : ''}`}
            </button>
          </>
        )}
      </div>

      <div className="bg-white p-4 rounded shadow">
        <h3 className="font-bold mb-2">{isStaff ? "Today's shop sales" : 'Your sales today'}</h3>
        {todaySales.sales.length === 0 ? (
          <p className="text-sm text-gray-500">No sales recorded yet today.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Time</th>
                  <th className="text-left">Item</th>
                  <th>Qty</th>
                  <th>Price</th>
                  <th>Total</th>
                  {isStaff && <th>By</th>}
                  {isStaff && <th></th>}
                </tr>
              </thead>
              <tbody>
                {todaySales.sales.map(s => (
                  <tr key={s._id} className="border-b">
                    <td className="py-1">{new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                    <td>{s.productType} {s.size}</td>
                    <td className="text-center">{s.quantity}</td>
                    <td className="text-center">{money(s.unitPrice)}</td>
                    <td className="text-center font-medium">{money(s.total)}</td>
                    {isStaff && <td className="text-center">{s.soldByName || '-'}</td>}
                    {isStaff && (
                      <td className="text-center">
                        <button onClick={() => deleteLine(s)} className="text-red-600 text-xs hover:underline">Delete</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-right font-bold mt-2">Total today: {money(todaySales.total)}</p>
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- Sales history (staff)
const SalesHistory = () => {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const pager = usePagination(rows, 25, [startDate, endDate]);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate && endDate) { params.append('startDate', startDate); params.append('endDate', endDate); }
      const res = await api.get(`/shop/reports/history?${params}`);
      setRows(res.data || []);
    } catch (err) {
      setRows([]);
      toast.error('Could not load sales');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const deleteLine = async (sale) => {
    if (!window.confirm(`Delete ${sale.productType} ${sale.size} x${sale.quantity} (${money(sale.total)})?`)) return;
    try {
      await api.delete(`/shop/sales/${sale._id}`);
      toast.success('Sale deleted');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting sale');
    }
  };

  const total = rows.reduce((sum, r) => sum + r.total, 0);

  return (
    <div>
      <div className="bg-white p-4 rounded shadow mb-4 flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-sm">Start Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border p-2 rounded" />
        </div>
        <div>
          <label className="block text-sm">End Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="border p-2 rounded" />
        </div>
        <button onClick={load} className="bg-blue-600 text-white px-4 py-2 rounded">Filter</button>
        <p className="text-sm text-gray-600 ml-auto">
          {rows.length} line(s) · Total sales: <strong>{money(total)}</strong>
        </p>
      </div>

      {loading ? (
        <div>Loading...</div>
      ) : rows.length === 0 ? (
        <div className="bg-white p-4 rounded shadow text-sm text-gray-500">No shop sales for this range.</div>
      ) : (
        <div className="bg-white p-4 rounded shadow overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2">Date</th>
                <th className="text-left">Item</th>
                <th>Qty</th>
                <th>Litres / kg</th>
                <th>Price</th>
                <th>Total</th>
                <th>Sold by</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pager.items.map(s => (
                <tr key={s._id} className="border-b">
                  <td className="py-1">{new Date(s.date).toLocaleDateString()}</td>
                  <td>{s.productType} {s.size}</td>
                  <td className="text-center">{s.quantity}</td>
                  <td className="text-center">{s.amount} {s.unit}</td>
                  <td className="text-center">{money(s.unitPrice)}</td>
                  <td className="text-center font-medium">{money(s.total)}</td>
                  <td className="text-center">{s.soldByName || '-'}</td>
                  <td className="text-center">
                    <button onClick={() => deleteLine(s)} className="text-red-600 text-xs hover:underline">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pager={pager} />
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- Summary (staff)
const ShopSummary = () => {
  const [period, setPeriod] = useState('daily');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const pager = usePagination(rows, 25, [period]);

  useEffect(() => {
    setLoading(true);
    api.get(`/shop/reports/summary?period=${period}`)
      .then(res => setRows(res.data || []))
      .catch(() => { setRows([]); toast.error('Could not load the summary'); })
      .finally(() => setLoading(false));
  }, [period]);

  const total = rows.reduce((sum, r) => sum + r.total, 0);

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2 items-center justify-between">
        <div className="flex space-x-2">
          {['daily', 'weekly', 'monthly'].map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1 rounded text-sm capitalize ${period === p ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}
            >
              {p}
            </button>
          ))}
        </div>
        <p className="text-sm text-gray-600">All-time shop sales: <strong>{money(total)}</strong></p>
      </div>

      {loading ? (
        <div>Loading...</div>
      ) : rows.length === 0 ? (
        <div className="bg-white p-4 rounded shadow text-sm text-gray-500">No shop sales yet.</div>
      ) : (
        <div className="bg-white p-4 rounded shadow overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2">Period</th>
                <th className="text-left">Product</th>
                <th>Items sold</th>
                <th>Litres / kg</th>
                <th>Sales</th>
              </tr>
            </thead>
            <tbody>
              {pager.items.map((r, idx) => (
                <tr key={idx} className="border-b">
                  <td className="py-1">{r._id.period}</td>
                  <td>{r._id.productType}</td>
                  <td className="text-center">{r.items}</td>
                  <td className="text-center">{r.amount.toFixed(2)} {unitOf(r._id.productType)}</td>
                  <td className="text-center font-medium">{money(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pager={pager} />
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- Prices (staff)
const ShopPrices = () => {
  const [products, setProducts] = useState([]);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const keyOf = (productType, size) => `${productType}|${size}`;

  const load = async () => {
    try {
      const res = await api.get('/shop/info');
      setProducts(res.data.products);
      const d = {};
      res.data.products.forEach(p => p.sizes.forEach(s => { d[keyOf(p.productType, s.label)] = s.price ?? ''; }));
      setDraft(d);
    } catch (err) {
      toast.error('Could not load prices');
    }
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    const prices = [];
    products.forEach(p => p.sizes.forEach(s => {
      const v = draft[keyOf(p.productType, s.label)];
      if (v !== '' && v !== null && v !== undefined) prices.push({ productType: p.productType, size: s.label, price: Number(v) });
    }));
    setSaving(true);
    try {
      await api.put('/shop/prices', { prices });
      toast.success('Shop prices saved');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error saving prices');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white p-4 rounded shadow">
      <h3 className="font-bold mb-1">Shop selling prices (KSh)</h3>
      <p className="text-sm text-gray-600 mb-4">
        These are the prices the shop attendant sells at, and they cannot change them. They are separate from the
        factory selling prices in Settings. Leave a size blank if the shop doesn't sell it yet.
      </p>
      {products.map(p => (
        <div key={p.productType} className="mb-4">
          <h4 className="font-semibold mb-2">{p.productType}</h4>
          {p.sizes.length === 0 ? (
            <p className="text-sm text-gray-500">No {p.unit === 'kg' ? 'weight' : 'litre'} sizes yet. Add them in Settings → Bottle Sizes.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {p.sizes.map(s => (
                <div key={s.label}>
                  <label className="block text-xs text-gray-500">{s.label}</label>
                  <input
                    type="number"
                    min="0"
                    value={draft[keyOf(p.productType, s.label)] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [keyOf(p.productType, s.label)]: e.target.value })}
                    placeholder="TBD"
                    className="border p-2 rounded w-full"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      <button onClick={save} disabled={saving} className="bg-green-600 text-white px-4 py-2 rounded disabled:opacity-50">
        {saving ? 'Saving...' : 'Save Shop Prices'}
      </button>
    </div>
  );
};

// ---------------------------------------------------------------- Page
const Shop = () => {
  const { user } = useAuth();
  const isStaff = ['Administrator', 'Manager'].includes(user?.role);
  const [tab, setTab] = useState('sale');

  const tabs = [
    { id: 'sale', label: 'Record Sale' },
    { id: 'history', label: 'Sales History' },
    { id: 'summary', label: 'Summary' },
    { id: 'prices', label: 'Prices' }
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Shop</h1>

      {isStaff && (
        <div className="flex flex-wrap gap-2 mb-4">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1 rounded text-sm ${tab === t.id ? 'bg-green-600 text-white' : 'bg-gray-200'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {(!isStaff || tab === 'sale') && <RecordSale isStaff={isStaff} />}
      {isStaff && tab === 'history' && <SalesHistory />}
      {isStaff && tab === 'summary' && <ShopSummary />}
      {isStaff && tab === 'prices' && <ShopPrices />}
    </div>
  );
};

export default Shop;

import React, { useState, useEffect } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';

// Each product has its own Selling Prices grid. `unit` is the kind of size the
// product is sold in: litre sizes (500ml, 1L ...) or weight sizes (250g, 1kg ...).
const PRODUCTS = [
  { key: 'yoghurt', label: 'Yoghurt', unit: 'L', note: null },
  { key: 'mala', label: 'Mala', unit: 'L', note: 'Leave a size blank until the client confirms its price.' },
  { key: 'kefir', label: 'Kefir', unit: 'L', note: 'All Kefir prices start blank until you set them here.' },
  { key: 'butter', label: 'Butter', unit: 'kg', note: 'Prices start blank until you set them here.' },
  { key: 'ghee', label: 'Ghee', unit: 'kg', note: 'Prices start blank until you set them here.' }
];

// Sizes saved before units existed are all litre sizes.
const unitOf = (size) => size.unit || 'L';

const Settings = () => {
  const [settings, setSettings] = useState({
    sellingPrices: { yoghurt: {}, mala: {}, kefir: {}, butter: {}, ghee: {} }
  });

  const [bottleSizes, setBottleSizes] = useState([]);
  const [inactiveSizes, setInactiveSizes] = useState([]);
  const [showInactive, setShowInactive] = useState(false);
  const [newSize, setNewSize] = useState({ label: '', litres: '', unit: 'L' });
  const [addingSize, setAddingSize] = useState(false);

  useEffect(() => {
    api.get('/settings').then(res => setSettings(res.data));
    fetchBottleSizes();
  }, []);

  const fetchBottleSizes = async () => {
    const res = await api.get('/bottle-sizes');
    setBottleSizes(res.data);
    // ?all=true returns every size regardless of isActive; deactivated ones
    // otherwise have no way to be found again in the UI.
    const allRes = await api.get('/bottle-sizes?all=true');
    setInactiveSizes(allRes.data.filter(s => !s.isActive));
  };

  const handleReactivateBottleSize = async (size) => {
    try {
      await api.put(`/bottle-sizes/${size._id}`, { isActive: true });
      toast.success(`${size.label} reactivated`);
      fetchBottleSizes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error reactivating bottle size');
    }
  };

  const handleChange = (e) => {
    setSettings({ ...settings, [e.target.name]: e.target.value });
  };

  const handlePriceChange = (product, size, value) => {
    setSettings({
      ...settings,
      sellingPrices: {
        ...settings.sellingPrices,
        [product]: {
          ...settings.sellingPrices?.[product],
          [size]: value === '' ? null : parseFloat(value)
        }
      }
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.put('/settings', settings);
      toast.success('Settings updated');
    } catch (err) {
      toast.error('Error updating settings');
    }
  };

  const handleAddBottleSize = async (e) => {
    e.preventDefault();
    if (!newSize.label.trim() || !newSize.litres) {
      toast.error('Enter both a label (e.g. 250g) and its size (e.g. 0.25)');
      return;
    }
    setAddingSize(true);
    try {
      await api.post('/bottle-sizes', {
        label: newSize.label.trim(),
        litres: parseFloat(newSize.litres),
        unit: newSize.unit
      });
      toast.success(`${newSize.label.trim()} added`);
      setNewSize({ label: '', litres: '', unit: newSize.unit });
      fetchBottleSizes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error adding bottle size');
    } finally {
      setAddingSize(false);
    }
  };

  const handleDeactivateBottleSize = async (size) => {
    if (!window.confirm(`Remove "${size.label}" from active bottle sizes? Existing records using it are unaffected.`)) return;
    try {
      await api.delete(`/bottle-sizes/${size._id}`);
      toast.success(`${size.label} deactivated`);
      fetchBottleSizes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deactivating bottle size');
    }
  };

  const renderPriceGrid = ({ key, label, unit, note }) => {
    const sizes = bottleSizes.filter(s => unitOf(s) === unit);
    return (
      <div key={key}>
        <h3 className="font-semibold mb-2">{label} Selling Prices (KSh)</h3>
        {sizes.length === 0 ? (
          <p className="text-sm text-gray-500">
            No {unit === 'kg' ? 'weight' : 'litre'} sizes yet. Add one in Bottle Sizes above
            (choose "{unit === 'kg' ? 'Weight (kg)' : 'Litres (L)'}").
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {sizes.map(s => (
              <div key={s._id}>
                <label className="block text-xs text-gray-500">{s.label}</label>
                <input
                  type="number"
                  value={settings.sellingPrices?.[key]?.[s.label] ?? ''}
                  onChange={(e) => handlePriceChange(key, s.label, e.target.value)}
                  placeholder="TBD"
                  className="border p-2 rounded w-full"
                />
              </div>
            ))}
          </div>
        )}
        {note && sizes.length > 0 && <p className="text-xs text-gray-500 mt-1">{note}</p>}
      </div>
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Settings</h1>

      {/* Bottle Sizes management — separate from the main Settings form
          since it saves immediately (its own collection), not on "Save
          Settings" below. */}
      <div className="bg-white p-4 rounded shadow max-w-lg mb-6">
        <h3 className="font-semibold mb-2">Bottle Sizes</h3>
        <p className="text-xs text-gray-500 mb-3">
          Add a size here and it becomes available across Packaging, Production Calculator and the prices below.
          Litre sizes (500ml, 1L...) are for Yoghurt, Mala and Kefir. Weight sizes (250g, 1kg...) are for Butter and Ghee.
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          {bottleSizes.map(size => (
            <span key={size._id} className="inline-flex items-center gap-1 bg-stone-100 border rounded px-2 py-1 text-sm">
              {size.label} <span className="text-gray-400">({size.litres} {unitOf(size)})</span>
              <button
                type="button"
                onClick={() => handleDeactivateBottleSize(size)}
                className="text-red-500 hover:text-red-700 ml-1"
                title="Deactivate this size"
              >
                ×
              </button>
            </span>
          ))}
        </div>

        <form onSubmit={handleAddBottleSize} className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder={newSize.unit === 'kg' ? 'Label (e.g. 250g)' : 'Label (e.g. 1.5L)'}
            value={newSize.label}
            onChange={(e) => setNewSize({ ...newSize, label: e.target.value })}
            className="border p-2 rounded flex-1 min-w-[140px]"
          />
          <input
            type="number"
            step="0.01"
            placeholder={newSize.unit === 'kg' ? 'Kilograms (e.g. 0.25)' : 'Litres (e.g. 1.5)'}
            value={newSize.litres}
            onChange={(e) => setNewSize({ ...newSize, litres: e.target.value })}
            className="border p-2 rounded flex-1 min-w-[140px]"
          />
          <select
            value={newSize.unit}
            onChange={(e) => setNewSize({ ...newSize, unit: e.target.value })}
            className="border p-2 rounded"
          >
            <option value="L">Litres (L)</option>
            <option value="kg">Weight (kg)</option>
          </select>
          <button type="submit" disabled={addingSize} className="bg-green-600 text-white px-4 py-2 rounded disabled:opacity-50">
            Add
          </button>
        </form>
        {newSize.unit === 'kg' && (
          <p className="text-xs text-gray-500 mt-2">
            For weight sizes enter the size in kilograms: 250g = 0.25, 500g = 0.5, 1kg = 1.
          </p>
        )}

        {inactiveSizes.length > 0 && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowInactive(!showInactive)}
              className="text-xs text-blue-600 underline"
            >
              {showInactive ? 'Hide' : 'Show'} deactivated sizes ({inactiveSizes.length})
            </button>
            {showInactive && (
              <div className="flex flex-wrap gap-2 mt-2">
                {inactiveSizes.map(size => (
                  <span key={size._id} className="inline-flex items-center gap-1 bg-gray-100 text-gray-500 border rounded px-2 py-1 text-sm">
                    {size.label} <span className="text-gray-400">({size.litres} {unitOf(size)})</span>
                    <button
                      type="button"
                      onClick={() => handleReactivateBottleSize(size)}
                      className="text-green-600 hover:text-green-800 ml-1 font-medium"
                      title="Reactivate this size"
                    >
                      ↺ Restore
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="bg-white p-4 rounded shadow max-w-lg space-y-4">
        <div>
          <label className="block text-sm font-medium">Company Name</label>
          <input name="companyName" value={settings.companyName || ''} onChange={handleChange} className="border p-2 rounded w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium">Address</label>
          <input name="address" value={settings.address || ''} onChange={handleChange} className="border p-2 rounded w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium">Phone</label>
          <input name="phone" value={settings.phone || ''} onChange={handleChange} className="border p-2 rounded w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium">Email</label>
          <input name="email" value={settings.email || ''} onChange={handleChange} className="border p-2 rounded w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium">Currency</label>
          <input name="currency" value={settings.currency || ''} onChange={handleChange} className="border p-2 rounded w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium">Culture Cost per Sachet (KSh)</label>
          <input
            name="cultureCostPerSachet"
            type="number"
            value={settings.cultureCostPerSachet || ''}
            onChange={handleChange}
            className="border p-2 rounded w-full"
          />
          <p className="text-xs text-gray-500 mt-1">
            Used only if no "Culture" ingredient with a unit cost exists in Inventory.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium">Labour Cost per Batch (KSh)</label>
          <input
            name="labourCostPerBatch"
            type="number"
            value={settings.labourCostPerBatch ?? ''}
            onChange={handleChange}
            className="border p-2 rounded w-full"
          />
          <p className="text-xs text-gray-500 mt-1">
            Flat labour cost added to every batch, regardless of product or size.
          </p>
        </div>

        {PRODUCTS.map(renderPriceGrid)}

        <button type="submit" className="bg-green-600 text-white px-4 py-2 rounded">Save Settings</button>
      </form>
    </div>
  );
};

export default Settings;
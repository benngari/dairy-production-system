import React, { useState, useEffect } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';

const Settings = () => {
  const [settings, setSettings] = useState({
    sellingPrices: { yoghurt: {}, mala: {}, kefir: {} }
  });

  // Bottle sizes used to be three separate hardcoded arrays
  // (YOGHURT_SIZES/MALA_SIZES/KEFIR_SIZES, always identical). They're now
  // fetched from /api/bottle-sizes, and this page also lets an
  // Administrator add a new size (e.g. 1.5L) directly — it'll then appear
  // here, in Packaging, and in Production Calculator with no code change.
  const [bottleSizes, setBottleSizes] = useState([]);
  const [inactiveSizes, setInactiveSizes] = useState([]);
  const [showInactive, setShowInactive] = useState(false);
  const [newSize, setNewSize] = useState({ label: '', litres: '' });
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
      toast.error('Enter both a label (e.g. 1.5L) and litres (e.g. 1.5)');
      return;
    }
    setAddingSize(true);
    try {
      await api.post('/bottle-sizes', {
        label: newSize.label.trim(),
        litres: parseFloat(newSize.litres)
      });
      toast.success(`${newSize.label.trim()} added`);
      setNewSize({ label: '', litres: '' });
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

  const renderPriceGrid = (product, label, blankNote) => (
    <div>
      <h3 className="font-semibold mb-2">{label} Selling Prices (KSh)</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
        {bottleSizes.map(({ label: size }) => (
          <div key={size}>
            <label className="block text-xs text-gray-500">{size}</label>
            <input
              type="number"
              value={settings.sellingPrices?.[product]?.[size] ?? ''}
              onChange={(e) => handlePriceChange(product, size, e.target.value)}
              placeholder="TBD"
              className="border p-2 rounded w-full"
            />
          </div>
        ))}
      </div>
      {blankNote && <p className="text-xs text-gray-500 mt-1">{blankNote}</p>}
    </div>
  );

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Settings</h1>

      {/* Bottle Sizes management — separate from the main Settings form
          since it saves immediately (its own collection), not on "Save
          Settings" below. */}
      <div className="bg-white p-4 rounded shadow max-w-lg mb-6">
        <h3 className="font-semibold mb-2">Bottle Sizes</h3>
        <p className="text-xs text-gray-500 mb-3">
          Add a new bottle size here and it becomes available across Packaging, Production Calculator, and pricing below - no developer change needed.
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          {bottleSizes.map(size => (
            <span key={size._id} className="inline-flex items-center gap-1 bg-stone-100 border rounded px-2 py-1 text-sm">
              {size.label} <span className="text-gray-400">({size.litres}L)</span>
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
        <form onSubmit={handleAddBottleSize} className="flex gap-2">
          <input
            type="text"
            placeholder="Label (e.g. 1.5L)"
            value={newSize.label}
            onChange={(e) => setNewSize({ ...newSize, label: e.target.value })}
            className="border p-2 rounded flex-1"
          />
          <input
            type="number"
            step="0.01"
            placeholder="Litres (e.g. 1.5)"
            value={newSize.litres}
            onChange={(e) => setNewSize({ ...newSize, litres: e.target.value })}
            className="border p-2 rounded w-32"
          />
          <button type="submit" disabled={addingSize} className="bg-green-600 text-white px-4 py-2 rounded disabled:opacity-50">
            Add
          </button>
        </form>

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
                    {size.label} <span className="text-gray-400">({size.litres}L)</span>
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

        {renderPriceGrid('yoghurt', 'Yoghurt', null)}
        {renderPriceGrid('mala', 'Mala', 'Leave a size blank until the client confirms its price.')}
        {renderPriceGrid('kefir', 'Kefir', 'All Kefir prices start blank until you set them here.')}

        <button type="submit" className="bg-green-600 text-white px-4 py-2 rounded">Save Settings</button>
      </form>
    </div>
  );
};

export default Settings;
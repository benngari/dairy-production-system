import React, { useState, useEffect } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { todayString, prettyDay, relativeDay } from '../utils/dates';

// Raw milk that went bad (usually the whole tank for the day). Recorded as a
// loss of litres x the raw-milk price: nothing was produced, so there is no
// revenue to offset it and the Dashboard profit goes down by that amount.
const SpoiltMilk = () => {
  const { user } = useAuth();
  const [litres, setLitres] = useState('');
  const [date, setDate] = useState(() => todayString());
  const [notes, setNotes] = useState('');
  const [costPerLitre, setCostPerLitre] = useState(0);
  const [entries, setEntries] = useState([]);
  const [saving, setSaving] = useState(false);

  const todayStr = todayString();
  const loss = (parseFloat(litres) || 0) * costPerLitre;

  const load = async () => {
    try {
      const res = await api.get('/spoilage');
      setCostPerLitre(res.data.costPerLitre);
      setEntries(res.data.entries || []);
    } catch (err) {
      toast.error('Could not load spoilt milk records');
    }
  };

  useEffect(() => { load(); }, []);

  const handleSave = async () => {
    if (!(parseFloat(litres) > 0)) {
      toast.error('Enter the litres of milk that spoilt');
      return;
    }
    if (!date) {
      toast.error('Choose the date');
      return;
    }
    setSaving(true);
    try {
      await api.post('/spoilage', { litres: parseFloat(litres), date, notes });
      toast.success(`Recorded: KSh ${loss.toFixed(2)} lost`);
      setLitres('');
      setNotes('');
      setDate(todayString());
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error recording spoilt milk');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry) => {
    if (!window.confirm(`Delete this record (${entry.litres} L, KSh ${entry.totalLoss.toFixed(2)})? The loss will no longer count against profit.`)) return;
    try {
      await api.delete(`/spoilage/${entry._id}`);
      toast.success('Record deleted');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting record');
    }
  };

  return (
    <div>
      <div className="bg-white p-4 rounded shadow mb-4">
        <h3 className="font-bold mb-1">Record spoilt milk</h3>
        <p className="text-sm text-gray-600 mb-3">
          Use this when raw milk went bad before it could be made into anything (for example the whole tank for the day).
          Nothing was produced, so it is a pure loss and lowers that day's profit on the Dashboard.
        </p>

        <label className="block text-sm font-medium">Date</label>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <input
            type="date"
            value={date}
            max={todayStr}
            onChange={(e) => setDate(e.target.value)}
            className="border p-2 rounded"
          />
          {date && (
            <span className="text-sm text-gray-600">
              Recording for <strong>{prettyDay(date)}</strong> ({relativeDay(date)})
            </span>
          )}
        </div>

        <label className="block text-sm font-medium">Milk that spoilt (Litres)</label>
        <input
          type="number"
          min="0"
          step="0.1"
          value={litres}
          onChange={(e) => setLitres(e.target.value)}
          className="border p-2 rounded w-full sm:w-1/2 mb-3"
        />

        <textarea
          placeholder="Notes (optional), e.g. cooling failed overnight"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="border p-2 rounded w-full"
        />

        <div className="mt-3 p-3 rounded border text-sm">
          Raw milk price: <strong>KSh {costPerLitre}</strong> per litre.
          {loss > 0 && (
            <> Loss: {litres} L × KSh {costPerLitre} = <strong className="text-red-600">KSh {loss.toFixed(2)}</strong></>
          )}
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="mt-3 bg-red-600 text-white px-4 py-2 rounded disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Record Spoilt Milk'}
        </button>
      </div>

      <div className="bg-white p-4 rounded shadow">
        <h3 className="font-bold mb-2">Recent spoilt milk records</h3>
        {entries.length === 0 ? (
          <p className="text-sm text-gray-500">None recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Date</th>
                  <th>Litres</th>
                  <th>Price / L</th>
                  <th>Loss</th>
                  <th>By</th>
                  <th className="text-left">Notes</th>
                  {user?.role === 'Administrator' && <th></th>}
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e._id} className="border-b">
                    <td className="py-1">{new Date(e.date).toLocaleDateString()}</td>
                    <td className="text-center">{e.litres}</td>
                    <td className="text-center">KSh {e.costPerLitre}</td>
                    <td className="text-center text-red-600 font-medium">KSh {e.totalLoss.toFixed(2)}</td>
                    <td className="text-center">{e.recordedByName || '-'}</td>
                    <td>{e.notes || '-'}</td>
                    {user?.role === 'Administrator' && (
                      <td className="text-center">
                        <button onClick={() => handleDelete(e)} className="text-red-600 text-sm hover:underline">Delete</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default SpoiltMilk;

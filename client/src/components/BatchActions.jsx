import React, { useState } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';
import { todayString, prettyDay } from '../utils/dates';

// The date a Reports row is showing, as 'YYYY-MM-DD' in the viewer's own
// timezone, so the picker opens on the same date the table displays.
const localDayString = (value) => {
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// "Change date" + "Delete" for one batch row in Reports (Administrator only).
const BatchActions = ({ item, onDelete, onChanged }) => {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  const start = () => {
    if (!item.productionId) {
      toast.error('This record has no linked batch to change (legacy data)');
      return;
    }
    setDate(localDayString(item.date));
    setEditing(true);
  };

  const save = async () => {
    if (!date) {
      toast.error('Choose a date');
      return;
    }
    setSaving(true);
    try {
      const res = await api.patch(`/production/${item.productionId}/date`, { date });
      toast.success(res.data?.unchanged ? 'That batch is already on that day' : `Batch moved to ${prettyDay(date)}`);
      setEditing(false);
      onChanged();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error changing date');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <input
          type="date"
          value={date}
          max={todayString()}
          onChange={(e) => setDate(e.target.value)}
          aria-label="New batch date"
          className="border p-1 rounded text-sm"
        />
        <button onClick={save} disabled={saving} className="text-green-700 text-sm hover:underline disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
        <button onClick={() => setEditing(false)} disabled={saving} className="text-gray-600 text-sm hover:underline">
          Cancel
        </button>
      </span>
    );
  }

  return (
    <>
      <button onClick={start} className="text-blue-600 text-sm hover:underline mr-3">Change date</button>
      <button onClick={onDelete} className="text-red-600 text-sm hover:underline">Delete</button>
    </>
  );
};

export default BatchActions;
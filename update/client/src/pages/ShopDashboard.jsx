import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api/client';
import toast from 'react-hot-toast';
import { todayString, shiftDay } from '../utils/dates';

const money = (n) => `KSh ${(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

const Card = ({ label, value, sub }) => (
  <div className="bg-white p-4 rounded shadow">
    <h3 className="text-gray-500 text-sm">{label}</h3>
    <p className="text-2xl font-bold">{value}</p>
    {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
  </div>
);

// The shop's ACTUAL sales (what was really sold over the counter), as opposed
// to the production dashboard's expected profit. For now the shop's profit is
// simply total sales: no cost is deducted.
const ShopDashboard = () => {
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/shop/dashboard')
      .then(res => setData(res.data))
      .catch(() => toast.error('Could not load shop figures'));
  }, []);

  if (!data) return <div>Loading...</div>;

  const days = Array.from({ length: 14 }, (_, i) => shiftDay(todayString(), i - 13));
  const byDay = Object.fromEntries((data.daily || []).map(d => [d._id, d.total]));
  const chartData = days.map(d => ({ day: d.slice(5), sales: byDay[d] || 0 }));
  const productNames = [...new Set([...data.today.byProduct.map(p => p._id), ...data.allTime.byProduct.map(p => p._id)])];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-1">Shop Dashboard</h1>
      <p className="text-sm text-gray-500 mb-4">Actual sales made in the shop. Shop profit = total sales (cost not deducted yet).</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <Card label="Shop Sales Today" value={money(data.today.revenue)} />
        <Card label="Sales Recorded Today" value={data.today.transactions} sub={`${data.today.items} item(s)`} />
        <Card label="Shop Sales (All Time)" value={money(data.allTime.revenue)} />
        <Card label="Items Sold (All Time)" value={data.allTime.items} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <div className="bg-white p-4 rounded shadow">
          <h3 className="font-bold mb-2">Sales by product</h3>
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2">Product</th>
                <th>Today</th>
                <th>All time</th>
              </tr>
            </thead>
            <tbody>
              {productNames.map(name => (
                <tr key={name} className="border-b">
                  <td className="py-1">{name}</td>
                  <td className="text-center">{money(data.today.byProduct.find(p => p._id === name)?.total)}</td>
                  <td className="text-center">{money(data.allTime.byProduct.find(p => p._id === name)?.total)}</td>
                </tr>
              ))}
              {productNames.length === 0 && (
                <tr><td colSpan="3" className="py-2 text-gray-500">No shop sales yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-white p-4 rounded shadow">
          <h3 className="font-bold mb-2">Last 14 days</h3>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={chartData}>
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => money(v)} />
                <Bar dataKey="sales" fill="#16a34a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded shadow">
        <h3 className="font-bold mb-2">Recent shop sales</h3>
        {data.recent.length === 0 ? (
          <p className="text-sm text-gray-500">None yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Date</th>
                  <th className="text-left">Item</th>
                  <th>Qty</th>
                  <th>Total</th>
                  <th>Sold by</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map(s => (
                  <tr key={s._id} className="border-b">
                    <td className="py-1">{new Date(s.date).toLocaleDateString()}</td>
                    <td>{s.productType} {s.size}</td>
                    <td className="text-center">{s.quantity}</td>
                    <td className="text-center font-medium">{money(s.total)}</td>
                    <td className="text-center">{s.soldByName || '-'}</td>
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

export default ShopDashboard;

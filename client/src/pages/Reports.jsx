import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import EmptyState from '../components/EmptyState';
import TableSkeleton from '../components/TableSkeleton';

// Defined OUTSIDE Reports (not inside its render body) so it's a stable
// component reference across renders. When a component is declared inside
// another component's function body, React treats it as a brand-new
// component type on every re-render of the parent — which unmounts and
// remounts it, including any inputs inside it. That's what was causing the
// WhatsApp phone number field to lose focus after every keystroke: typing
// a digit updated state in Reports, Reports re-rendered, which recreated
// ExportButtons from scratch each time.
const ExportButtons = ({
  onExportPDF, onExportExcel,
  waOpen, setWaOpen, waPhone, setWaPhone, waFormat, setWaFormat, waSending, onSendWhatsApp
}) => (
  <div className="flex flex-wrap items-start gap-2">
    <button onClick={onExportPDF} className="bg-red-600 text-white px-4 py-2 rounded">Export PDF</button>
    <button onClick={onExportExcel} className="bg-green-600 text-white px-4 py-2 rounded">Export Excel</button>
    <button onClick={() => setWaOpen(!waOpen)} className="bg-emerald-600 text-white px-4 py-2 rounded">
      Send via WhatsApp
    </button>
    {waOpen && (
      <div className="flex flex-wrap items-center gap-2 bg-white border rounded p-2 w-full">
        <input
          type="tel"
          placeholder="e.g. 2547XXXXXXXX"
          value={waPhone}
          onChange={(e) => setWaPhone(e.target.value)}
          className="border p-2 rounded flex-1 min-w-[180px]"
        />
        <select value={waFormat} onChange={(e) => setWaFormat(e.target.value)} className="border p-2 rounded">
          <option value="pdf">PDF</option>
          <option value="excel">Excel</option>
        </select>
        <button
          onClick={onSendWhatsApp}
          disabled={waSending}
          className="bg-emerald-600 text-white px-4 py-2 rounded disabled:opacity-50"
        >
          {waSending ? 'Preparing...' : 'Generate & Open WhatsApp'}
        </button>
      </div>
    )}
  </div>
);

const Reports = () => {
  const [tab, setTab] = useState('history');
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [period, setPeriod] = useState('daily');
  const [summary, setSummary] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [ingredientUsage, setIngredientUsage] = useState([]);
  const [ingredientsLoading, setIngredientsLoading] = useState(false);
  const [consumption, setConsumption] = useState({ ingredients: [], packaging: [] });
  const [consumptionLoading, setConsumptionLoading] = useState(false);
  const [dailyStockHistory, setDailyStockHistory] = useState([]);
  const [dailyStockSummary, setDailyStockSummary] = useState([]);
  const [dailyStockLoading, setDailyStockLoading] = useState(false);

  // --- WhatsApp share state (shared across tabs — only one tab is ever
  // visible at a time, same pattern as the rest of this component) ---
  const [waOpen, setWaOpen] = useState(false);
  const [waPhone, setWaPhone] = useState('');
  const [waFormat, setWaFormat] = useState('pdf');
  const [waSending, setWaSending] = useState(false);

  const { user } = useAuth();

  useEffect(() => {
    fetchHistory();
  }, []);

  useEffect(() => {
    if (tab === 'summary') fetchSummary();
    if (tab === 'ingredients') fetchIngredientUsage();
    if (tab === 'consumption') fetchConsumption();
    if (tab === 'daily-stock') fetchDailyStockData();
  }, [tab, period]);

  const fetchHistory = async () => {
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const res = await api.get(`/reports/production-history?${params}`);
      setHistory(res.data || []);
    } catch (err) {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleDeleteBatch = async (item) => {
    if (!item.productionId) {
      toast.error('This record has no linked batch to delete (legacy data)');
      return;
    }
    if (!window.confirm('Delete this batch? This restores ingredient and bottle stock.')) return;
    try {
      await api.delete(`/production/${item.productionId}`);
      toast.success('Batch deleted, stock restored');
      fetchHistory();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting batch');
    }
  };

  const handleDeleteDailyStock = async (item) => {
    if (!window.confirm(`Move ${item.productType} ${item.size} (${new Date(item.date).toLocaleDateString()}) to trash?`)) return;
    try {
      await api.delete(`/daily-stock/${item._id}`);
      toast.success('Moved to trash');
      fetchDailyStockData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting entry');
    }
  };

  const fetchSummary = async () => {
    setSummaryLoading(true);
    try {
      const res = await api.get(`/reports/summary?period=${period}`);
      setSummary(res.data || []);
    } catch (err) {
      setSummary([]);
    } finally {
      setSummaryLoading(false);
    }
  };

  const fetchIngredientUsage = async () => {
    setIngredientsLoading(true);
    try {
      const res = await api.get('/reports/ingredient-usage');
      setIngredientUsage(res.data || []);
    } catch (err) {
      setIngredientUsage([]);
    } finally {
      setIngredientsLoading(false);
    }
  };

  const fetchConsumption = async () => {
    setConsumptionLoading(true);
    try {
      const res = await api.get('/reports/inventory-consumption');
      setConsumption(res.data || { ingredients: [], packaging: [] });
    } catch (err) {
      setConsumption({ ingredients: [], packaging: [] });
    } finally {
      setConsumptionLoading(false);
    }
  };

  const fetchDailyStockData = async () => {
    setDailyStockLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const [historyRes, summaryRes] = await Promise.all([
        api.get(`/daily-stock/history?${params}`),
        api.get(`/daily-stock/summary?${params}`)
      ]);
      setDailyStockHistory(historyRes.data || []);
      setDailyStockSummary(summaryRes.data || []);
    } catch (err) {
      setDailyStockHistory([]);
      setDailyStockSummary([]);
    } finally {
      setDailyStockLoading(false);
    }
  };

  // Generic export — builds the query string from whichever filters are
  // relevant to the currently active tab, so every report type can export.
  const buildExportParams = () => {
    const params = new URLSearchParams();
    params.append('type', tab === 'history' ? 'production-history' : tab === 'summary' ? 'summary' : tab === 'ingredients' ? 'ingredient-usage' : tab === 'consumption' ? 'inventory-consumption' : 'daily-stock');
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (tab === 'summary') params.append('period', period);
    return params;
  };

  const handleExportPDF = async () => {
    try {
      const params = buildExportParams();
      const res = await api.get(`/reports/export/pdf?${params}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${params.get('type')}_report.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error exporting PDF');
    }
  };

  const handleExportExcel = async () => {
    try {
      const params = buildExportParams();
      const res = await api.get(`/reports/export/excel?${params}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${params.get('type')}_report.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error exporting Excel');
    }
  };

  // Generates a signed, 48h share link on the backend, then opens WhatsApp
  // (wa.me) pre-filled with a message containing that link. The user still
  // has to tap Send inside WhatsApp themselves — there's no way to send a
  // file automatically to an arbitrary number without WhatsApp's paid
  // Business API, which this app doesn't integrate with.
  const handleSendWhatsApp = async () => {
    const digits = waPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      toast.error('Enter a valid phone number with country code (e.g. 2547XXXXXXXX)');
      return;
    }
    setWaSending(true);
    try {
      const params = buildExportParams();
      const res = await api.post('/reports/share-link', {
        type: params.get('type'),
        format: waFormat,
        startDate: params.get('startDate') || undefined,
        endDate: params.get('endDate') || undefined,
        period: params.get('period') || undefined
      });
      const reportLabel = params.get('type').replace(/-/g, ' ');
      const message = `Here's the ${reportLabel} report: ${res.data.url}\n\n(Link expires in 48 hours)`;
      const waLink = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
      window.open(waLink, '_blank');
      setWaOpen(false);
      setWaPhone('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error creating share link');
    } finally {
      setWaSending(false);
    }
  };

  const exportButtonProps = {
    onExportPDF: handleExportPDF,
    onExportExcel: handleExportExcel,
    waOpen, setWaOpen, waPhone, setWaPhone, waFormat, setWaFormat, waSending,
    onSendWhatsApp: handleSendWhatsApp
  };

  const tabs = [
    { id: 'history', label: 'Production History' },
    { id: 'summary', label: 'Daily/Weekly/Monthly' },
    { id: 'ingredients', label: 'Ingredient Usage' },
    { id: 'consumption', label: 'Inventory Consumption' },
    { id: 'daily-stock', label: 'Daily Stock & Sales' }
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Reports</h1>

      <div className="flex space-x-2 mb-4">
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

      {tab === 'history' && (
        <>
          <div className="bg-white p-4 rounded shadow mb-4 flex flex-wrap gap-4 items-end">
            <div>
              <label className="block text-sm">Start Date</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border p-2 rounded" />
            </div>
            <div>
              <label className="block text-sm">End Date</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="border p-2 rounded" />
            </div>
            <button onClick={fetchHistory} className="bg-blue-600 text-white px-4 py-2 rounded">Filter</button>
            <ExportButtons {...exportButtonProps} />
          </div>

          {historyLoading ? (
            <TableSkeleton rows={6} cols={9} />
          ) : history.length === 0 ? (
            <EmptyState icon="📋" title="No batches recorded yet" subtitle="Batches you record in Production Calculator will show up here." />
          ) : (
          <table className="min-w-full bg-white shadow rounded">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-left">Date</th>
                <th>Product</th>
                <th>Flavours</th>
                <th>Colours</th>
                <th>Milk (L)</th>
                <th>Output</th>
                <th>Cost</th>
                <th>Revenue</th>
                <th>Profit</th>
                <th>Status</th>
                <th>User</th>
                {user?.role === 'Administrator' && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {(history || []).map((item, idx) => (
                <tr key={idx} className="border-b">
                  <td className="p-2">{new Date(item.date).toLocaleDateString()}</td>
                  <td>{item.recipeName}</td>
                  <td>{(item.flavours || []).join(', ') || '-'}</td>
                  <td>{(item.colours || []).join(', ') || '-'}</td>
                  <td>{item.milkUsed}</td>
                  <td>{item.output}</td>
                  <td>{item.totalCost != null ? `KSh ${item.totalCost.toFixed(2)}` : '-'}</td>
                  <td>{item.revenue != null ? `KSh ${item.revenue.toFixed(2)}` : '-'}</td>
                  <td>{item.profit != null ? `KSh ${item.profit.toFixed(2)}` : '-'}</td>
                  <td>{item.status}</td>
                  <td>{item.user}</td>
                  {user?.role === 'Administrator' && (
                    <td>
                      <button onClick={() => handleDeleteBatch(item)} className="text-red-600 text-sm hover:underline">
                        Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </>
      )}

      {tab === 'summary' && (
        <>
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
            <ExportButtons {...exportButtonProps} />
          </div>
          {summaryLoading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : summary.length === 0 ? (
            <EmptyState icon="📊" title="No summary data yet" subtitle="Once batches are recorded, this view rolls them up by day, week, or month." />
          ) : (
          <table className="min-w-full bg-white shadow rounded">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-left">Period</th>
                <th>Product</th>
                <th>Batches</th>
                <th>Milk (L)</th>
                <th>Cost</th>
                <th>Revenue</th>
                <th>Profit</th>
              </tr>
            </thead>
            <tbody>
              {(summary || []).map((row, idx) => (
                <tr key={idx} className="border-b">
                  <td className="p-2">{row._id?.period}</td>
                  <td>{row._id?.productType}</td>
                  <td>{row.batches}</td>
                  <td>{row.milkLitres?.toFixed(2)}</td>
                  <td>KSh {(row.totalCost || 0).toFixed(2)}</td>
                  <td>KSh {(row.totalRevenue || 0).toFixed(2)}</td>
                  <td>KSh {(row.totalProfit || 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </>
      )}

      {tab === 'ingredients' && (
        <>
          <div className="mb-4 flex justify-end">
            <ExportButtons {...exportButtonProps} />
          </div>
          {ingredientsLoading ? (
            <TableSkeleton rows={5} cols={3} />
          ) : ingredientUsage.length === 0 ? (
            <EmptyState icon="🧪" title="No ingredient usage yet" subtitle="Ingredient consumption from recorded batches will appear here." />
          ) : (
          <table className="min-w-full bg-white shadow rounded">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-left">Ingredient</th>
                <th>Total Used</th>
                <th>Unit</th>
              </tr>
            </thead>
            <tbody>
              {(ingredientUsage || []).map((row, idx) => (
                <tr key={idx} className="border-b">
                  <td className="p-2">{row._id}</td>
                  <td>{row.totalQuantity?.toFixed(2)}</td>
                  <td>{row.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </>
      )}

      {tab === 'consumption' && (
        <>
          <div className="mb-4 flex justify-end">
            <ExportButtons {...exportButtonProps} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded shadow">
              <h3 className="font-semibold mb-2">Ingredients Consumed</h3>
              {consumptionLoading ? (
                <TableSkeleton rows={4} cols={1} />
              ) : (consumption.ingredients || []).length === 0 ? (
                <EmptyState icon="🧪" title="Nothing consumed yet" />
              ) : (
                <ul className="text-sm space-y-1">
                  {(consumption.ingredients || []).map((i, idx) => (
                    <li key={idx}>{i.name}: {i.totalUsed.toFixed(2)} {i.unit}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="bg-white p-4 rounded shadow">
              <h3 className="font-semibold mb-2">Bottles Consumed</h3>
              {consumptionLoading ? (
                <TableSkeleton rows={4} cols={1} />
              ) : (consumption.packaging || []).length === 0 ? (
                <EmptyState icon="🍼" title="No bottles used yet" />
              ) : (
                <ul className="text-sm space-y-1">
                  {(consumption.packaging || []).map((p, idx) => (
                    <li key={idx}>{p.size}: {p.totalUsed} bottles</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {tab === 'daily-stock' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded shadow flex flex-wrap gap-4 items-end">
            <div>
              <label className="block text-sm">Start Date</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border p-2 rounded" />
            </div>
            <div>
              <label className="block text-sm">End Date</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="border p-2 rounded" />
            </div>
            <button onClick={fetchDailyStockData} className="bg-blue-600 text-white px-4 py-2 rounded">Filter</button>
            <ExportButtons {...exportButtonProps} />
          </div>

          <div className="bg-white p-4 rounded shadow">
            <h3 className="font-semibold mb-2">Daily Totals</h3>
            {dailyStockLoading ? (
              <TableSkeleton rows={5} cols={3} />
            ) : dailyStockSummary.length === 0 ? (
              <EmptyState icon="📅" title="No sales recorded for this range" subtitle="Adjust the date filter above or record sales in Daily Stock & Revenue." />
            ) : (
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Date</th>
                  <th>Bottles Sold</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {(dailyStockSummary || []).map((row, idx) => (
                  <tr key={idx} className="border-b">
                    <td className="py-1">{row._id}</td>
                    <td className="text-center">{row.totalSold}</td>
                    <td className="text-center">KSh {(row.totalRevenue || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>

          <div className="bg-white p-4 rounded shadow">
            <h3 className="font-semibold mb-2">Detail by Product & Size</h3>
            {dailyStockLoading ? (
              <TableSkeleton rows={6} cols={8} />
            ) : dailyStockHistory.length === 0 ? (
              <EmptyState icon="📦" title="No detail rows for this range" subtitle="Adjust the date filter above or record sales in Daily Stock & Revenue." />
            ) : (
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Date</th>
                  <th>Product</th>
                  <th>Size</th>
                  <th>Opening</th>
                  <th>Added</th>
                  <th>Closing</th>
                  <th>Sold</th>
                  <th>Revenue</th>
                  {user?.role === 'Administrator' && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {(dailyStockHistory || []).map((row) => (
                  <tr key={row._id} className="border-b">
                    <td className="py-1">{new Date(row.date).toLocaleDateString()}</td>
                    <td>{row.productType}</td>
                    <td>{row.size}</td>
                    <td className="text-center">{row.openingStock}</td>
                    <td className="text-center">{row.addedStock}</td>
                    <td className="text-center">{row.closingStock}</td>
                    <td className="text-center">{row.soldQuantity}</td>
                    <td className="text-center">KSh {(row.revenue || 0).toFixed(2)}</td>
                    {user?.role === 'Administrator' && (
                      <td className="text-center">
                        <button onClick={() => handleDeleteDailyStock(row)} className="text-red-600 text-sm hover:underline">Delete</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;
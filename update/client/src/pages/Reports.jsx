import React, { useState, useEffect, useRef } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import EmptyState from '../components/EmptyState';
import TableSkeleton from '../components/TableSkeleton';
import BatchActions from '../components/BatchActions';
import Pagination, { usePagination } from '../components/Pagination';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Small spinning ring shown inside a button while its action is running.
const ButtonSpinner = () => (
  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
  </svg>
);

// One action button. While ANY action is running (`busy` is not null) every
// button is disabled, so a slow server can't be hit by repeated taps. The
// button that was actually tapped shows a spinner and its working label;
// the others just dim.
const ActionButton = ({ kind, busy, color, idleLabel, busyLabel, onClick }) => {
  const active = busy === kind;
  return (
    <button
      onClick={onClick}
      disabled={!!busy}
      aria-busy={active}
      className={`${color} text-white px-4 py-2 rounded inline-flex items-center gap-2 ${
        active ? 'cursor-wait' : 'disabled:opacity-50 disabled:cursor-not-allowed'
      }`}
    >
      {active && <ButtonSpinner />}
      {active ? busyLabel : idleLabel}
    </button>
  );
};

// Kept OUTSIDE Reports (not inside its render body) so it stays a stable
// component and never remounts when the parent re-renders.
const ExportButtons = ({
  onExportPDF, onExportExcel,
  waFormat, setWaFormat, busy, slow, onSendWhatsApp,
  waStatus, onShareNow, onSaveFile
}) => (
  <div className="flex flex-wrap items-center gap-2">
    <ActionButton
      kind="pdf" busy={busy} onClick={onExportPDF}
      color="bg-red-600" idleLabel="Export PDF" busyLabel="Preparing PDF..."
    />
    <ActionButton
      kind="excel" busy={busy} onClick={onExportExcel}
      color="bg-green-600" idleLabel="Export Excel" busyLabel="Preparing Excel..."
    />
    <div className="flex items-center gap-1">
      <select
        value={waFormat}
        onChange={(e) => setWaFormat(e.target.value)}
        disabled={!!busy}
        aria-label="File format to share on WhatsApp"
        className="border p-2 rounded disabled:opacity-50"
      >
        <option value="pdf">PDF</option>
        <option value="excel">Excel</option>
      </select>
      <ActionButton
        kind="whatsapp" busy={busy} onClick={onSendWhatsApp}
        color="bg-emerald-600" idleLabel="Send via WhatsApp" busyLabel="Preparing..."
      />
    </div>

    {/* Shown only if an action is taking a while (e.g. the server was asleep),
        so a slow response doesn't look like the tap did nothing. */}
    {busy && slow && (
      <p role="status" className="w-full text-xs text-stone-500">
        Still working... if the server was asleep this can take up to a minute. Please don't tap again.
      </p>
    )}

    {/* Browser took too long after the tap, so it wants a fresh tap to open
        the share sheet. The file is already prepared — one more tap. */}
    {waStatus?.kind === 'ready' && (
      <div className="w-full flex flex-wrap items-center gap-2 bg-white border rounded p-2 text-sm">
        <span>Your {waStatus.label} is ready.</span>
        <button
          onClick={onShareNow}
          disabled={!!busy}
          className="bg-emerald-600 text-white px-3 py-1 rounded disabled:opacity-50"
        >
          Share now
        </button>
      </div>
    )}

    {/* This browser won't attach this kind of file to WhatsApp itself (phones
        are stricter about spreadsheets than PDFs). Both options below start
        from a real tap, so the browser never blocks them as pop-ups. */}
    {waStatus?.kind === 'fallback' && (
      <div className="w-full flex flex-wrap items-center gap-2 bg-white border rounded p-2 text-sm">
        <span>
          This browser can't attach {waStatus.fileKind} files to WhatsApp directly.
        </span>
        {waStatus.waLink && (
          <a
            href={waStatus.waLink}
            target="_blank"
            rel="noreferrer"
            className="bg-emerald-600 text-white px-3 py-1 rounded"
          >
            Send link on WhatsApp
          </a>
        )}
        <button onClick={onSaveFile} className="border px-3 py-1 rounded">
          Save file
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
  const [shopSales, setShopSales] = useState([]);
  const [shopSummary, setShopSummary] = useState([]);
  const [shopLoading, setShopLoading] = useState(false);

  // --- WhatsApp share state (shared across tabs — only one tab is ever
  // visible at a time, same pattern as the rest of this component) ---
  const [waFormat, setWaFormat] = useState('pdf');
  // Which action is running right now (null = none). While one is running,
  // every export/share button is disabled.
  const [busy, setBusy] = useState(null); // null | 'pdf' | 'excel' | 'whatsapp' | 'share'
  const [slow, setSlow] = useState(false); // true once an action has run for 4s+
  const busyRef = useRef(null);
  const [waStatus, setWaStatus] = useState(null); // null | {kind:'ready',file,label} | {kind:'fallback',file,label,waLink,fileKind}

  const { user } = useAuth();

  // Shop reports are for Administrators and Managers only.
  const isStaff = ['Administrator', 'Manager'].includes(user?.role);
  const shopTabs = [
    { id: 'shop-sales', label: 'Shop Sales' },
    { id: 'shop-summary', label: 'Shop Summary' }
  ];

  // Paging for the lists that grow every day. They go back to page 1 when the
  // date filter / period changes, and step back automatically if the last
  // item on the last page is deleted.
  const historyPager = usePagination(history, 25, [startDate, endDate]);
  const summaryPager = usePagination(summary, 25, [period]);
  const dailyTotalsPager = usePagination(dailyStockSummary, 25, [startDate, endDate]);
  const dailyDetailPager = usePagination(dailyStockHistory, 50, [startDate, endDate]);
  const shopSalesPager = usePagination(shopSales, 25, [startDate, endDate]);
  const shopSummaryPager = usePagination(shopSummary, 25, [period]);

  useEffect(() => {
    fetchHistory();
  }, []);

  // A prepared file is stale as soon as the report, filters or format change.
  useEffect(() => {
    setWaStatus(null);
  }, [tab, period, startDate, endDate, waFormat]);

  // If an action is still running after 4 seconds, show the "still working"
  // hint. Cleared automatically the moment the action finishes.
  useEffect(() => {
    if (!busy) { setSlow(false); return undefined; }
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [busy]);

  useEffect(() => {
    if (tab === 'summary') fetchSummary();
    if (tab === 'ingredients') fetchIngredientUsage();
    if (tab === 'consumption') fetchConsumption();
    if (tab === 'daily-stock') fetchDailyStockData();
    if (tab === 'shop-sales' && isStaff) fetchShopSales();
    if (tab === 'shop-summary' && isStaff) fetchShopSummary();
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

  const fetchShopSales = async () => {
    setShopLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate && endDate) {
        params.append('startDate', startDate);
        params.append('endDate', endDate);
      }
      const res = await api.get(`/shop/reports/history?${params}`);
      setShopSales(res.data || []);
    } catch (err) {
      setShopSales([]);
    } finally {
      setShopLoading(false);
    }
  };

  const fetchShopSummary = async () => {
    setShopLoading(true);
    try {
      const res = await api.get(`/shop/reports/summary?period=${period}`);
      setShopSummary(res.data || []);
    } catch (err) {
      setShopSummary([]);
    } finally {
      setShopLoading(false);
    }
  };
  // Generic export — builds the query string from whichever filters are
  // relevant to the currently active tab, so every report type can export.
  const buildExportParams = () => {
    const typeByTab = {
      history: 'production-history',
      summary: 'summary',
      ingredients: 'ingredient-usage',
      consumption: 'inventory-consumption',
      'daily-stock': 'daily-stock',
      'shop-sales': 'shop-sales',
      'shop-summary': 'shop-summary'
    };
    const params = new URLSearchParams();
    params.append('type', typeByTab[tab] || 'production-history');
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (tab === 'summary' || tab === 'shop-summary') params.append('period', period);
    return params;
  };

  // Runs ONE export/share action at a time. The ref (not only the state) is
  // what blocks a second tap that lands before React has re-rendered the
  // buttons as disabled.
  const runBusy = async (kind, action) => {
    if (busyRef.current) return;
    busyRef.current = kind;
    setBusy(kind);
    try {
      await action();
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  };

  const handleExportPDF = () => runBusy('pdf', async () => {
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
      toast.success('PDF downloaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error exporting PDF');
    }
  });

  const handleExportExcel = () => runBusy('excel', async () => {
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
      toast.success('Excel downloaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error exporting Excel');
    }
  });

  // Builds the real PDF/Excel file using the same authenticated export
  // endpoints as the Export buttons, as a File object ready to share.
  const buildReportFile = async () => {
    const params = buildExportParams();
    const isExcel = waFormat === 'excel';
    const res = await api.get(`/reports/export/${isExcel ? 'excel' : 'pdf'}?${params}`, { responseType: 'blob' });
    const type = params.get('type');
    const stamp = new Date().toISOString().split('T')[0];
    const file = new File(
      [res.data],
      `${type}_report_${stamp}.${isExcel ? 'xlsx' : 'pdf'}`,
      { type: isExcel ? XLSX_MIME : 'application/pdf' }
    );
    return { file, label: `${type.replace(/-/g, ' ')} report` };
  };

  const downloadFile = (file) => {
    const url = window.URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', file.name);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  // Sends the REAL file through the device's share sheet, where WhatsApp
  // appears as an option; you then pick any chat or group. This is the
  // browser's Web Share feature — supported on phones and some desktop
  // browsers. Where the browser refuses the file (e.g. Excel on many
  // phones, or Brave on desktop), you get a one-tap WhatsApp link plus a
  // Save file button instead.
  const handleSendWhatsApp = () => runBusy('whatsapp', async () => {
    setWaStatus(null);
    try {
      const { file, label } = await buildReportFile();

      const canShareFiles =
        typeof navigator.canShare === 'function' &&
        typeof navigator.share === 'function' &&
        navigator.canShare({ files: [file] });

      if (!canShareFiles) {
        // This browser won't attach this file type itself. Also prepare a
        // download link, so there is a one-tap way to get it into WhatsApp.
        let waLink = null;
        try {
          const params = buildExportParams();
          const linkRes = await api.post('/reports/share-link', {
            type: params.get('type'),
            format: waFormat,
            startDate: params.get('startDate') || undefined,
            endDate: params.get('endDate') || undefined,
            period: params.get('period') || undefined
          });
          const message = `Here's the ${label}: ${linkRes.data.url}\n\n(Link expires in 48 hours)`;
          waLink = `https://wa.me/?text=${encodeURIComponent(message)}`;
        } catch (e) { /* no link available: "Save file" still works */ }
        setWaStatus({ kind: 'fallback', label, file, waLink, fileKind: waFormat === 'excel' ? 'Excel' : 'PDF' });
        return;
      }

      try {
        await navigator.share({ files: [file], title: label, text: label });
      } catch (err) {
        if (err.name === 'AbortError') return; // you closed the share sheet
        if (err.name === 'NotAllowedError') {
          // The server took long enough (e.g. waking up) that the browser
          // no longer treats this as a direct result of your tap.
          setWaStatus({ kind: 'ready', file, label });
          return;
        }
        throw err;
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not prepare the report');
    }
  });

  // Second tap for the "ready" case above — opens the share sheet straight
  // away with the file that is already prepared.
  const handleShareNow = () => runBusy('share', async () => {
    if (waStatus?.kind !== 'ready') return;
    try {
      await navigator.share({ files: [waStatus.file], title: waStatus.label, text: waStatus.label });
      setWaStatus(null);
    } catch (err) {
      if (err.name !== 'AbortError') toast.error('Could not open the share sheet');
    }
  });

  // Saves the prepared file to the device (started by a real tap).
  const handleSaveFile = () => {
    if (waStatus?.kind !== 'fallback') return;
    downloadFile(waStatus.file);
    toast.success('File saved to your device');
  };

  const exportButtonProps = {
    onExportPDF: handleExportPDF,
    onExportExcel: handleExportExcel,
    waFormat, setWaFormat, busy, slow,
    onSendWhatsApp: handleSendWhatsApp,
    waStatus,
    onShareNow: handleShareNow,
    onSaveFile: handleSaveFile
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

      <div className="flex flex-wrap gap-2 mb-4">
        {[...tabs, ...(isStaff ? shopTabs : [])].map(t => (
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
          <>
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
              {historyPager.items.map((item, idx) => (
                <tr key={item.productionId || idx} className="border-b">
                  <td className="p-2">{new Date(item.date).toLocaleDateString()}</td>
                  <td>{item.recipeName}</td>
                  <td>{(item.flavours || []).join(', ') || '-'}</td>
                  <td>{(item.colours || []).join(', ') || '-'}</td>
                  <td>{item.milkUsed}</td>
                  <td>{item.output}{['Butter', 'Ghee'].includes(item.productType) ? ' kg' : ''}</td>
                  <td>{item.totalCost != null ? `KSh ${item.totalCost.toFixed(2)}` : '-'}</td>
                  <td>{item.revenue != null ? `KSh ${item.revenue.toFixed(2)}` : '-'}</td>
                  <td>{item.profit != null ? `KSh ${item.profit.toFixed(2)}` : '-'}</td>
                  <td>{item.status}</td>
                  <td>{item.user}</td>
                  {user?.role === 'Administrator' && (
                    <td className="whitespace-nowrap">
                      <BatchActions
                        key={item.productionId || idx}
                        item={item}
                        onDelete={() => handleDeleteBatch(item)}
                        onChanged={fetchHistory}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pager={historyPager} />
          </>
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
          <>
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
              {summaryPager.items.map((row, idx) => (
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
          <Pagination pager={summaryPager} />
          </>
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

      {tab === 'shop-sales' && isStaff && (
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
            <button onClick={fetchShopSales} className="bg-blue-600 text-white px-4 py-2 rounded">Filter</button>
            <ExportButtons {...exportButtonProps} />
          </div>

          {shopLoading ? (
            <TableSkeleton rows={6} cols={8} />
          ) : shopSales.length === 0 ? (
            <EmptyState icon="🛒" title="No shop sales for this range" subtitle="Sales recorded in the Shop will show up here." />
          ) : (
          <>
          <p className="text-sm text-gray-600 mb-2">
            Total sales in this list: <strong>KSh {shopSales.reduce((sum, r) => sum + (r.total || 0), 0).toFixed(2)}</strong>
          </p>
          <table className="min-w-full bg-white shadow rounded text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-left">Date</th>
                <th className="text-left">Item</th>
                <th>Qty</th>
                <th>Litres / kg</th>
                <th>Price</th>
                <th>Total</th>
                <th>Sold by</th>
              </tr>
            </thead>
            <tbody>
              {shopSalesPager.items.map((s) => (
                <tr key={s._id} className="border-b">
                  <td className="p-2">{new Date(s.date).toLocaleDateString()}</td>
                  <td>{s.productType} {s.size}</td>
                  <td className="text-center">{s.quantity}</td>
                  <td className="text-center">{s.amount} {s.unit}</td>
                  <td className="text-center">KSh {s.unitPrice.toFixed(2)}</td>
                  <td className="text-center font-medium">KSh {s.total.toFixed(2)}</td>
                  <td className="text-center">{s.soldByName || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pager={shopSalesPager} />
          </>
          )}
        </>
      )}

      {tab === 'shop-summary' && isStaff && (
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

          {shopLoading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : shopSummary.length === 0 ? (
            <EmptyState icon="🛒" title="No shop sales yet" subtitle="Once the shop records sales, they are rolled up here by day, week or month." />
          ) : (
          <>
          <table className="min-w-full bg-white shadow rounded text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-left">Period</th>
                <th className="text-left">Product</th>
                <th>Items sold</th>
                <th>Litres / kg</th>
                <th>Sales</th>
              </tr>
            </thead>
            <tbody>
              {shopSummaryPager.items.map((r, idx) => (
                <tr key={idx} className="border-b">
                  <td className="p-2">{r._id.period}</td>
                  <td>{r._id.productType}</td>
                  <td className="text-center">{r.items}</td>
                  <td className="text-center">{r.amount.toFixed(2)}</td>
                  <td className="text-center font-medium">KSh {r.total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pager={shopSummaryPager} />
          </>
          )}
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
            <>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Date</th>
                  <th>Bottles Sold</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {dailyTotalsPager.items.map((row, idx) => (
                  <tr key={idx} className="border-b">
                    <td className="py-1">{row._id}</td>
                    <td className="text-center">{row.totalSold}</td>
                    <td className="text-center">KSh {(row.totalRevenue || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination pager={dailyTotalsPager} />
            </>
            )}
          </div>

          <div className="bg-white p-4 rounded shadow">
            <h3 className="font-semibold mb-2">Detail by Product & Size</h3>
            {dailyStockLoading ? (
              <TableSkeleton rows={6} cols={8} />
            ) : dailyStockHistory.length === 0 ? (
              <EmptyState icon="📦" title="No detail rows for this range" subtitle="Adjust the date filter above or record sales in Daily Stock & Revenue." />
            ) : (
            <>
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
                  <th>Spoiled</th>
                  <th>Revenue</th>
                  {user?.role === 'Administrator' && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {dailyDetailPager.items.map((row) => (
                  <tr key={row._id} className="border-b">
                    <td className="py-1">{new Date(row.date).toLocaleDateString()}</td>
                    <td>{row.productType}</td>
                    <td>{row.size}</td>
                    <td className="text-center">{row.openingStock}</td>
                    <td className="text-center">{row.addedStock}</td>
                    <td className="text-center">{row.closingStock}</td>
                    <td className="text-center">{row.soldQuantity}</td>
                    <td className="text-center">{row.spoiledQuantity || 0}</td>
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
            <Pagination pager={dailyDetailPager} />
            </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;
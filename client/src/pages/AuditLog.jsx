
import React, { useState, useEffect } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';

const ENTITY_TYPES = [
  'All',
  'Production',
  'Ingredient',
  'Packaging',
  'Recipe',
  'DailyStock',
  'Settings',
  'User'
];

const PAGE_SIZE = 25;

const ACTION_COLORS = {
  create: 'text-green-600',
  update: 'text-blue-600',
  delete: 'text-red-600',
  restore: 'text-green-600',
  permanent_delete: 'text-red-800 font-bold',
  role_change: 'text-purple-600',
  password_reset: 'text-orange-600',
  activate: 'text-green-600',
  deactivate: 'text-red-600',
  stock_adjust: 'text-gray-600',
  login: 'text-sky-600',
  logout: 'text-amber-600',
  register: 'text-teal-600'
};

const AuditLog = () => {
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Load audit logs and reload when the entity filter changes.
  useEffect(() => {
    fetchLogs();
  }, [filter]);

  // Return to the first page when the search or filter changes.
  useEffect(() => {
    setPage(1);
  }, [filter, search]);

  const fetchLogs = async ({ isManualRefresh = false } = {}) => {
    if (isManualRefresh) setRefreshing(true);

    try {
      const params =
        filter !== 'All' ? `?entityType=${encodeURIComponent(filter)}` : '';

      const res = await api.get(`/audit-log${params}`);

      setLogs(Array.isArray(res.data) ? res.data : []);

      if (isManualRefresh) {
        toast.success('Audit log refreshed');
      }
    } catch (err) {
      toast.error('Failed to load audit log');
    } finally {
      setLoading(false);
      if (isManualRefresh) setRefreshing(false);
    }
  };

  // Search the already-filtered results.
  const searchLower = search.trim().toLowerCase();

  const filteredLogs = searchLower
    ? logs.filter(log =>
        (log.userName || '').toLowerCase().includes(searchLower) ||
        (log.action || '').toLowerCase().includes(searchLower) ||
        (log.entityType || '').toLowerCase().includes(searchLower) ||
        (log.entityLabel || '').toLowerCase().includes(searchLower) ||
        (log.details || '').toLowerCase().includes(searchLower)
      )
    : logs;

  // Pagination calculations.
  const total = filteredLogs.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Keep the current page valid if the number of results decreases.
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, total);

  const paginatedLogs = filteredLogs.slice(
    startIndex,
    startIndex + PAGE_SIZE
  );

  const changePage = (nextPage) => {
    setPage(Math.max(1, Math.min(nextPage, totalPages)));
  };

  const buttonStyle =
    'px-3 py-1.5 border rounded-md text-sm transition-colors ' +
    'disabled:opacity-40 disabled:cursor-not-allowed ' +
    'hover:bg-gray-100 disabled:hover:bg-transparent';

  return (
    <div className="w-full min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl font-bold">Audit Log</h1>

        <button
          type="button"
          onClick={() => fetchLogs({ isManualRefresh: true })}
          disabled={refreshing}
          className="flex items-center gap-1.5 text-sm text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
        >
          {refreshing && (
            <span className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin inline-block" />
          )}
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Filters and search */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {ENTITY_TYPES.map(t => (
          <button
            type="button"
            key={t}
            onClick={() => setFilter(t)}
            className={`px-3 py-1 rounded text-sm ${
              filter === t
                ? 'bg-green-600 text-white'
                : 'bg-gray-200 hover:bg-gray-300'
            }`}
          >
            {t}
          </button>
        ))}

        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by user, action, item, details..."
          className="border p-1.5 rounded text-sm flex-1 min-w-[200px] ml-auto"
        />
      </div>

      {/* Audit log table */}
      {loading ? (
        <div className="p-4 text-center text-gray-500">
          Loading audit log...
        </div>
      ) : (
        <>
          <div className="w-full overflow-x-auto rounded shadow">
            <table className="min-w-full bg-white">
              <thead>
                <tr className="border-b bg-gray-50">
                  <th className="p-2 text-left whitespace-nowrap">Date/Time</th>
                  <th className="p-2 text-left whitespace-nowrap">User</th>
                  <th className="p-2 text-left whitespace-nowrap">Action</th>
                  <th className="p-2 text-left whitespace-nowrap">Entity</th>
                  <th className="p-2 text-left whitespace-nowrap">Label</th>
                  <th className="p-2 text-left">Details</th>
                </tr>
              </thead>

              <tbody>
                {paginatedLogs.map(log => (
                  <tr key={log._id} className="border-b hover:bg-gray-50">
                    <td className="p-2 text-sm text-gray-500 whitespace-nowrap">
                      {log.timestamp
                        ? new Date(log.timestamp).toLocaleString()
                        : '-'}
                    </td>

                    <td className="p-2 text-sm">
                      {log.userName || '-'}
                    </td>

                    <td
                      className={`p-2 text-sm capitalize whitespace-nowrap ${
                        ACTION_COLORS[log.action] || ''
                      }`}
                    >
                      {(log.action || '-').replace(/_/g, ' ')}
                    </td>

                    <td className="p-2 text-sm whitespace-nowrap">
                      {log.entityType || '-'}
                    </td>

                    <td className="p-2 text-sm">
                      {log.entityLabel || '-'}
                    </td>

                    <td className="p-2 text-sm text-gray-500">
                      {log.details || '-'}
                    </td>
                  </tr>
                ))}

                {total === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-6 text-center text-gray-500"
                    >
                      {searchLower
                        ? 'No matching activity found.'
                        : 'No activity recorded yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {total > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4 pb-2">
              <div className="text-sm text-gray-600">
                Showing{' '}
                <span className="font-medium">{startIndex + 1}</span>
                {'–'}
                <span className="font-medium">{endIndex}</span>
                {' of '}
                <span className="font-medium">{total}</span>
                {' entries'}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => changePage(currentPage - 1)}
                  disabled={currentPage === 1}
                  className={buttonStyle}
                >
                  Previous
                </button>

                <span className="text-sm text-gray-700 whitespace-nowrap px-1">
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => changePage(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                  className={buttonStyle}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AuditLog;

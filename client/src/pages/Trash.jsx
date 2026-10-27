
import React, { useState, useEffect } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';

const CATEGORY_TABS = [
  {
    id: 'ingredients',
    label: 'Ingredients',
    endpoint: '/ingredients',
    labelFn: (item) => item.name
  },
  {
    id: 'packaging',
    label: 'Packaging',
    endpoint: '/packaging',
    labelFn: (item) => item.size
  },
  {
    id: 'recipes',
    label: 'Recipes',
    endpoint: '/recipes',
    labelFn: (item) => item.name
  },
  {
    id: 'dailyStock',
    label: 'Daily Stock',
    endpoint: '/daily-stock',
    labelFn: (item) =>
      `${item.productType} ${item.size} - ${new Date(item.date).toLocaleDateString()}`
  }
];

const TABS = [{ id: 'all', label: 'All' }, ...CATEGORY_TABS];
const PAGE_SIZE = 25;

const Trash = () => {
  const [tab, setTab] = useState('all');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  useEffect(() => {
    fetchTrash();
  }, [tab]);

  // Reset pagination when changing categories.
  useEffect(() => {
    setPage(1);
  }, [tab]);

  const fetchTrash = async () => {
    setLoading(true);

    try {
      if (tab === 'all') {
        const results = await Promise.all(
          CATEGORY_TABS.map(t =>
            api.get(`${t.endpoint}/trash`).then(res =>
              (res.data || []).map(item => ({
                ...item,
                _category: t.id,
                _endpoint: t.endpoint,
                _label: t.labelFn(item)
              }))
            )
          )
        );

        const merged = results
          .flat()
          .sort(
            (a, b) =>
              new Date(b.deletedAt || 0) - new Date(a.deletedAt || 0)
          );

        setItems(merged);
      } else {
        const activeTab = CATEGORY_TABS.find(t => t.id === tab);
        const res = await api.get(`${activeTab.endpoint}/trash`);

        setItems(
          (res.data || []).map(item => ({
            ...item,
            _category: tab,
            _endpoint: activeTab.endpoint,
            _label: activeTab.labelFn(item)
          }))
        );
      }

      setPage(current => Math.min(current, Math.max(1, Math.ceil(items.length / PAGE_SIZE))));
    } catch (err) {
      toast.error('Failed to load trash');
      setItems([]);
      setPage(1);
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async (item) => {
    try {
      await api.patch(`${item._endpoint}/${item._id}/restore`);
      toast.success('Restored');
      await fetchTrash();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error restoring item');
    }
  };

  const handlePermanentDelete = async (item) => {
    if (!window.confirm('Permanently delete this item? This cannot be undone.')) {
      return;
    }

    try {
      await api.delete(`${item._endpoint}/${item._id}/permanent`);
      toast.success('Permanently deleted');
      await fetchTrash();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting item');
    }
  };

  const categoryLabel = (id) =>
    CATEGORY_TABS.find(t => t.id === id)?.label || id;

  // Pagination calculations.
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, total);

  const paginatedItems = items.slice(startIndex, startIndex + PAGE_SIZE);

  const changePage = (nextPage) => {
    setPage(Math.max(1, Math.min(nextPage, totalPages)));
  };

  const buttonStyle =
    'px-3 py-1.5 border rounded-md text-sm transition-colors ' +
    'disabled:opacity-40 disabled:cursor-not-allowed ' +
    'hover:bg-gray-100 disabled:hover:bg-transparent';

  return (
    <div className="w-full min-w-0">
      <h1 className="text-2xl font-bold mb-4">Trash</h1>

      <p className="text-sm text-gray-500 mb-4">
        Deleted items are kept here until permanently removed. Production
        batches are not included - deleting a batch immediately restores its
        stock and cannot be undone from here.
      </p>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {TABS.map(t => (
          <button
            type="button"
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-1 rounded text-sm ${
              tab === t.id
                ? 'bg-green-600 text-white'
                : 'bg-gray-200 hover:bg-gray-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-4 text-center text-gray-500">
          Loading trash...
        </div>
      ) : (
        <>
          {/* Responsive table */}
          <div className="w-full overflow-x-auto rounded shadow">
            <table className="min-w-full bg-white">
              <thead>
                <tr className="border-b bg-gray-50">
                  {tab === 'all' && (
                    <th className="p-2 text-left whitespace-nowrap">
                      Category
                    </th>
                  )}
                  <th className="p-2 text-left">Item</th>
                  <th className="p-2 text-left whitespace-nowrap">
                    Deleted By
                  </th>
                  <th className="p-2 text-left whitespace-nowrap">
                    Deleted At
                  </th>
                  <th className="p-2 text-left whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {paginatedItems.map(item => (
                  <tr
                    key={`${item._category}-${item._id}`}
                    className="border-b hover:bg-gray-50"
                  >
                    {tab === 'all' && (
                      <td className="p-2 text-xs text-gray-500">
                        {categoryLabel(item._category)}
                      </td>
                    )}

                    <td className="p-2 text-sm">
                      {item._label || '-'}
                    </td>

                    <td className="p-2 text-sm text-gray-500">
                      {item.deletedBy?.name || 'Unknown'}
                    </td>

                    <td className="p-2 text-sm text-gray-500 whitespace-nowrap">
                      {item.deletedAt
                        ? new Date(item.deletedAt).toLocaleString()
                        : '-'}
                    </td>

                    <td className="p-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleRestore(item)}
                        className="text-green-600 text-sm mr-3 hover:underline"
                      >
                        Restore
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePermanentDelete(item)}
                        className="text-red-700 text-sm font-semibold hover:underline"
                      >
                        Delete Forever
                      </button>
                    </td>
                  </tr>
                ))}

                {total === 0 && (
                  <tr>
                    <td
                      colSpan={tab === 'all' ? 5 : 4}
                      className="p-6 text-center text-gray-500"
                    >
                      Trash is empty.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination controls */}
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

export default Trash;

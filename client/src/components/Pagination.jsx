import { useState, useEffect } from 'react';

// Splits a long list into pages. Goes back to page 1 whenever anything in
// `resetOn` changes (filters, search), and never lets the page number run past
// the last page if the list gets shorter (e.g. after Refresh).
export const usePagination = (items, pageSize = 25, resetOn = []) => {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, resetOn);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    page: current, totalPages, total, pageSize, start, setPage
  };
};

// "Showing 1–25 of 143     Previous   Page 1 of 6   Next"
const Pagination = ({ pager }) => {
  if (!pager || pager.total === 0) return null;
  const { page, totalPages, total, pageSize, start, setPage } = pager;
  const btn = 'border px-3 py-1 rounded disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mt-3 text-sm">
      <span className="text-gray-600">
        Showing {start + 1}–{Math.min(start + pageSize, total)} of {total}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setPage(page - 1)} disabled={page <= 1} className={btn}>
          Previous
        </button>
        <span className="text-gray-700">Page {page} of {totalPages}</span>
        <button type="button" onClick={() => setPage(page + 1)} disabled={page >= totalPages} className={btn}>
          Next
        </button>
      </div>
    </div>
  );
};

export default Pagination;
import React from 'react';
import Skeleton from './Skeleton';

// Generic placeholder for a data table: a header-row shimmer plus `rows`
// body-row shimmers, `cols` wide. Used on data-heavy pages (Reports, Users)
// so the page shows an obvious "still loading" shape instead of a blank
// table or (worse) a flash of "No data yet" while the real fetch is still
// in flight — relevant given Render's free-tier cold starts can take 50s+.
const TableSkeleton = ({ rows = 5, cols = 5 }) => (
  <div className="app-card">
    <div className="flex gap-4 mb-3 pb-2 border-b border-stone-200">
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton key={i} className="h-3 flex-1" />
      ))}
    </div>
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  </div>
);

export default TableSkeleton;
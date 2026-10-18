// Day helpers for 'YYYY-MM-DD' strings. They use UTC arithmetic, so the
// browser's timezone can never push a date forward or back by a day. The
// server also counts days in UTC, so these always agree with the Dashboard.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseDay = (s) => new Date(`${s}T00:00:00Z`);

export const todayString = () => new Date().toISOString().split('T')[0];

export const shiftDay = (s, n) => {
  const d = parseDay(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().split('T')[0];
};

// 'YYYY-MM-DD' -> 'Sun 11 Oct 2026'
export const prettyDay = (s) => {
  const d = parseDay(s);
  if (isNaN(d.getTime())) return '';
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

// 'YYYY-MM-DD' -> 'today' | 'yesterday' | '3 days ago'
export const relativeDay = (s) => {
  const days = Math.round((parseDay(todayString()) - parseDay(s)) / 86400000);
  if (isNaN(days)) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days > 1) return `${days} days ago`;
  return `${-days} days ahead`;
};

// For timestamps that come back from the server: 'Mon 12 Oct'
// (shown in the viewer's own timezone, like the dates elsewhere in the app).
export const prettyLocalDate = (value) => {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
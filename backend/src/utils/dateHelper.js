const TZ = 'Asia/Kolkata';

export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

export function fiscalYear(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year').value);
  const month = Number(parts.find((p) => p.type === 'month').value);
  return month >= 4 ? year : year - 1;
}

export function daysUntil(dateLike) {
  if (!dateLike) return null;
  const target = new Date(`${String(dateLike).slice(0, 10)}T00:00:00`);
  const today = new Date(`${todayISO()}T00:00:00`);
  return Math.round((target - today) / 86_400_000);
}

export function expiryBucket(dateLike) {
  const days = daysUntil(dateLike);
  if (days === null) return 'safe';
  if (days < 0) return 'expired';
  if (days <= 30) return 'd30';
  if (days <= 60) return 'd60';
  if (days <= 90) return 'd90';
  return 'safe';
}

export function formatDate(dateLike) {
  if (!dateLike) return '';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: TZ }).format(
    new Date(`${String(dateLike).slice(0, 10)}T00:00:00`),
  );
}

export function monthStart(date = new Date()) {
  return `${todayISO().slice(0, 7)}-01`;
}

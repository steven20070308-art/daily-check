export function dateKey(date = new Date(), timeZone = 'Asia/Taipei') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function getGreeting(date = new Date(), timeZone = 'Asia/Taipei') {
  const hour = Number(new Intl.DateTimeFormat('en', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date));
  if (hour >= 5 && hour < 12) return '早安';
  if (hour >= 12 && hour < 18) return '午安';
  return '晚安';
}

export function shiftDateKey(key, amount) {
  const [year, month, day] = key.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + amount));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

export function dayDifference(fromKey, toKey) {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function formatDate(dateValue, timeZone = 'Asia/Taipei', options = {}, language = 'zh-TW') {
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '未設定';
  return new Intl.DateTimeFormat(language, {
    timeZone,
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    ...options,
  }).format(date);
}

export function daysSince(isoDate, now = new Date(), timeZone = 'Asia/Taipei') {
  if (!isoDate) return 0;
  const earlier = dateKey(new Date(isoDate), timeZone);
  return Math.max(0, dayDifference(earlier, dateKey(now, timeZone)));
}

export function daysAgoIso(days, now = new Date()) {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

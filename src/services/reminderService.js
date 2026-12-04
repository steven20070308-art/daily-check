import { dateKey } from '../domain/date.js';

export function reminderIsDue(data, now = new Date(), dismissedDate = '') {
  const { timezone, reminderEnabled, reminderTime } = data.profile;
  if (!reminderEnabled) return false;
  const today = dateKey(now, timezone);
  if (dismissedDate === today) return false;
  if (data.activityLogs.some((log) => log.localDate === today)) return false;
  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return localTime >= reminderTime;
}

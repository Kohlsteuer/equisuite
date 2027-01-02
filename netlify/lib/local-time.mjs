// Öffnungszeiten, Tage und Uhrzeiten gelten nach Ortszeit, der Server läuft in UTC
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const berlin = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

/** Zeitpunkt in Deutschland: { day: '2026-06-01', weekday: 0 (Montag) bis 6, minutes: seit Mitternacht, time: '08:00' } */
export const localTime = (ms) => {
  const p = Object.fromEntries(berlin.formatToParts(ms).map(({ type, value }) => [type, value]));
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    weekday: WEEKDAYS.indexOf(p.weekday),
    minutes: Number(p.hour) * 60 + Number(p.minute),
    time: `${p.hour}:${p.minute}`
  };
};

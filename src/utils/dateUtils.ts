// src/utils/dateUtils.ts

/**
 * Rundet ein Datum auf die nächste Minute, indem Sekunden und Millisekunden auf 0 gesetzt werden.
 * @param date Das zu rundende Datum.
 * @returns Das gerundete Datum.
 */
export const roundDateToMinute = (date: Date): Date => {
  const roundedDate = new Date(date);
  roundedDate.setSeconds(0, 0); // Setzt Sekunden und Millisekunden auf 0
  return roundedDate;
};

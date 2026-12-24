import { MYANMAR_MONTHS, parseDateStr, toDateStr } from './format';

export interface PeriodRange {
  startDate: string; // inclusive YYYY-MM-DD
  endDate: string;   // inclusive YYYY-MM-DD
  label: string;
  key: string;       // unique identifier for this period
  totalDays: number;
}

export function clampSalaryDay(day: number): number {
  return Math.max(1, Math.min(28, Math.round(day || 1)));
}

export function getPeriodRange(
  anchorDate: Date,
  salaryDay: number,
  useSalaryPeriod: boolean
): PeriodRange {
  const dayOfMonth = anchorDate.getDate();
  const sDay = clampSalaryDay(salaryDay);

  if (!useSalaryPeriod || sDay === 1) {
    const start = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const end = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0);
    return {
      startDate: toDateStr(start),
      endDate: toDateStr(end),
      label: `${MYANMAR_MONTHS[start.getMonth()]} ${start.getFullYear()}`,
      key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
      totalDays: end.getDate(),
    };
  }

  let startYear = anchorDate.getFullYear();
  let startMonth = anchorDate.getMonth();

  if (dayOfMonth < sDay) {
    startMonth -= 1;
    if (startMonth < 0) {
      startMonth = 11;
      startYear -= 1;
    }
  }

  const start = new Date(startYear, startMonth, sDay);
  const end = new Date(startYear, startMonth + 1, sDay - 1);
  const totalDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;

  return {
    startDate: toDateStr(start),
    endDate: toDateStr(end),
    label: `${start.getDate()} ${MYANMAR_MONTHS[start.getMonth()]} – ${end.getDate()} ${MYANMAR_MONTHS[end.getMonth()]}`,
    key: `sal_${toDateStr(start)}`,
    totalDays,
  };
}

function addMonthsClamped(d: Date, deltaMonths: number): Date {
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + deltaMonths, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target;
}

export function shiftPeriodAnchor(
  anchorDate: Date,
  deltaMonths: number,
  salaryDay: number,
  useSalaryPeriod: boolean
): Date {
  const base = getPeriodRange(anchorDate, salaryDay, useSalaryPeriod);
  const start = parseDateStr(base.startDate);
  return addMonthsClamped(start, deltaMonths);
}

export function isDateInRange(dateStr: string, range: PeriodRange): boolean {
  return dateStr >= range.startDate && dateStr <= range.endDate;
}

export function advanceRecurringDate(
  dateStr: string,
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
): string {
  const d = parseDateStr(dateStr);
  switch (frequency) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      return toDateStr(d);
    case 'weekly':
      d.setDate(d.getDate() + 7);
      return toDateStr(d);
    case 'monthly':
      return toDateStr(addMonthsClamped(d, 1));
    case 'yearly':
      return toDateStr(addMonthsClamped(d, 12));
  }
}

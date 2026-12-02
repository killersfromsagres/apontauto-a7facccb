/** Datas de calendário do Excel/Prisma, sem interpretar dd/mm como mm/dd. */
export function maintenanceDate(
  value: unknown,
  date1904 = false,
  dateOrder: "DMY" | "MDY" = "DMY",
): Date | null {
  if (value instanceof Date)
    return Number.isNaN(value.getTime())
      ? null
      : calendarDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const serial = Number(raw);
  if (Number.isFinite(serial) && serial > 0 && serial < 100000 && /^\d+(?:\.\d+)?$/.test(raw)) {
    const utc = new Date((Math.floor(serial) - (date1904 ? 24107 : 25569)) * 86400000);
    return calendarDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
  }
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (iso) return calendarDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const br = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})(?:$|\s)/);
  if (br) {
    const first = Number(br[1]),
      second = Number(br[2]);
    const american = second > 12 || (first <= 12 && dateOrder === "MDY");
    return calendarDate(
      Number(br[3]) + (br[3].length === 2 ? 2000 : 0),
      american ? first : second,
      american ? second : first,
    );
  }
  return null;
}

function calendarDate(year: number, month: number, day: number): Date | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

export const maintenanceIsoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

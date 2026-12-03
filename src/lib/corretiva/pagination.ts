export const CORRECTIVE_PAGE_SIZE = 24;
/** Paginação só da apresentação; a coleção completa continua disponível para exportação. */
export function paginateCorrectives<T>(
  rows: T[],
  requestedPage: number,
  size = CORRECTIVE_PAGE_SIZE,
) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.max(1, Math.min(pages, requestedPage));
  const start = (page - 1) * size;
  return {
    page,
    pages,
    start: rows.length ? start + 1 : 0,
    end: Math.min(start + size, rows.length),
    rows: rows.slice(start, start + size),
  };
}

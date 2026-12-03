import { expect, it } from "vitest";
import { paginateCorrectives } from "./pagination";
it("limita os cartões a 24 e mantém a coleção inteira para o Excel", () => {
  const all = Array.from({ length: 10007 }, (_, i) => ({ id: i }));
  const pages = [];
  for (let p = 1; p <= Math.ceil(all.length / 24); p++) {
    const visible = paginateCorrectives(all, p);
    expect(visible.rows.length).toBeLessThanOrEqual(24);
    pages.push(...visible.rows);
  }
  expect(pages).toEqual(all);
  expect(all).toHaveLength(10007);
  expect(paginateCorrectives(all, 9999)).toMatchObject({
    page: 417,
    pages: 417,
    start: 9985,
    end: 10007,
  });
  expect(paginateCorrectives([], 4)).toMatchObject({
    page: 1,
    pages: 1,
    start: 0,
    end: 0,
    rows: [],
  });
});

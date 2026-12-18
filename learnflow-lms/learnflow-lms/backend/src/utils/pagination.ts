import type { PaginationMeta } from "../types/models";

// Computes zero-based Supabase range bounds from page & pageSize.
export function getPaginationRange(page = 1, pageSize = 20) {
  const safePage = Math.max(1, page);
  const safeSize = Math.min(100, Math.max(1, pageSize));
  const from = (safePage - 1) * safeSize;
  const to = from + safeSize - 1;
  return { page: safePage, pageSize: safeSize, from, to };
}

// Builds a standard pagination metadata object from total item count.
export function buildPaginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

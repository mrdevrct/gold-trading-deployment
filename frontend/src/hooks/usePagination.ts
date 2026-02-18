import { useMemo, useState } from "react";

type UsePaginationOptions = {
  pageSize?: number;
  initialPage?: number;
  totalItemsOverride?: number;
};

export default function usePagination<T>(
  items: T[],
  options: UsePaginationOptions = {}
) {
  const [page, setPage] = useState(options.initialPage ?? 1);
  const [pageSize, setPageSizeInternal] = useState(options.pageSize ?? 10);

  const totalItems = options.totalItemsOverride ?? items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);

  const pagedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    const end = start + pageSize;
    return items.slice(start, end);
  }, [currentPage, items, pageSize]);

  const goToPage = (nextPage: number) => {
    const safePage = Math.min(Math.max(nextPage, 1), totalPages);
    setPage(safePage);
  };

  const next = () => goToPage(currentPage + 1);
  const prev = () => goToPage(currentPage - 1);
  const setPageSize = (size: number) => {
    const newSize = Math.max(1, size);
    setPageSizeInternal(newSize);
    setPage(1);
  };

  return {
    page: currentPage,
    pageSize,
    totalItems,
    totalPages,
    pagedData,
    canNext: currentPage < totalPages,
    canPrev: currentPage > 1,
    setPage: goToPage,
    next,
    prev,
    setPageSize,
  };
}

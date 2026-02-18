import { ChevronLeft, ChevronRight } from "lucide-react";

type PaginationProps = {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  onNext?: () => void;
  onPrev?: () => void;
  canNext?: boolean;
  canPrev?: boolean;
};

export default function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onNext,
  onPrev,
  canNext = page < totalPages,
  canPrev = page > 1,
}: PaginationProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-white px-4 py-3 text-sm">
      <div className="text-xs text-gray-600">
        صفحه{" "}
        <span className="font-semibold text-gray-900">{page}</span> از{" "}
        <span className="font-semibold text-gray-900">{totalPages}</span>
        {totalItems !== undefined && (
          <>
            {" "}
            | مجموع{" "}
            <span className="font-semibold text-gray-900">
              {totalItems.toLocaleString("fa-IR")}
            </span>{" "}
            آیتم
          </>
        )}
        {pageSize && (
          <>
            {" "}
            | هر صفحه{" "}
            <span className="font-semibold text-gray-900">
              {pageSize.toLocaleString("fa-IR")}
            </span>
          </>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={!canPrev}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={!canNext}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

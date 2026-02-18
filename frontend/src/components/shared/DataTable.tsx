import React from "react";

type Align = "left" | "right" | "center";

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: Align;
  className?: string;
  render?: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  getRowKey?: (row: T, index: number) => string | number;
  emptyText?: React.ReactNode;
  loading?: boolean;
  loadingText?: string;
  tableClassName?: string;
  minWidthClassName?: string;
  headerRowClassName?: string;
  headerCellClassName?: string;
  bodyRowClassName?: string;
  bodyCellClassName?: string;
  renderSubRow?: (row: T) => React.ReactNode;
  isSubRowOpen?: (row: T) => boolean;
  subRowRowClassName?: string;
  subRowCellClassName?: string;
}

export default function DataTable<T>({
  columns,
  data,
  getRowKey,
  emptyText = "داده‌ای یافت نشد.",
  loading = false,
  loadingText = "در حال بارگذاری...",
  tableClassName = "",
  minWidthClassName = "",
  headerRowClassName = "",
  headerCellClassName = "",
  bodyRowClassName = "",
  bodyCellClassName = "",
  renderSubRow,
  isSubRowOpen,
  subRowRowClassName = "",
  subRowCellClassName = "",
}: DataTableProps<T>) {
  const alignClass = (align?: Align) => {
    switch (align) {
      case "left":
        return "text-left";
      case "center":
        return "text-center";
      default:
        return "text-right";
    }
  };

  return (
    <div className="overflow-x-auto">
      <table className={`${tableClassName} ${minWidthClassName}`.trim()}>
        <thead className={headerRowClassName}>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={`${headerCellClassName} ${alignClass(column.align)} ${column.className ?? ""}`.trim()}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.length === 0 && !loading ? (
            <tr>
              <td
                colSpan={columns.length}
                className={`${bodyCellClassName} text-center text-sm font-medium text-gray-500`}
              >
                {emptyText}
              </td>
            </tr>
          ) : (
            data.map((row, index) => {
              const key = getRowKey ? getRowKey(row, index) : index;
              const subRowOpen = Boolean(isSubRowOpen?.(row));
              const subRowContent = renderSubRow ? renderSubRow(row) : null;
              return (
                <React.Fragment key={key}>
                  <tr className={bodyRowClassName}>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={`${bodyCellClassName} ${alignClass(column.align)} ${column.className ?? ""}`.trim()}
                      >
                        {column.render
                          ? column.render(row)
                          : ((row as Record<string, unknown>)[column.key] as React.ReactNode)}
                      </td>
                    ))}
                  </tr>
                  {subRowOpen && subRowContent !== null && subRowContent !== undefined && (
                    <tr className={subRowRowClassName}>
                      <td
                        colSpan={columns.length}
                        className={`${bodyCellClassName} ${subRowCellClassName}`.trim()}
                      >
                        {subRowContent}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
      {loading && (
        <div className="border-t border-gray-100 bg-white px-4 py-3 text-sm font-medium text-gray-700">
          {loadingText}
        </div>
      )}
    </div>
  );
}

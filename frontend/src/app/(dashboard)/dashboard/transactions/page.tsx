/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";


import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DateObject } from "react-multi-date-picker";
import { AlertTriangle, Download, Printer, Search } from "lucide-react";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import Pagination from "@/components/shared/Pagination";
import useOrdersData, { type OrderRow } from "@/hooks/useOrdersData";
import usePagination from "@/hooks/usePagination";
import {
  getProductLabel,
  PRODUCT_TYPES,
  TRANSACTION_STATUS_BADGE_CLASSES,
  TRANSACTION_STATUS_FILTERS,
  TRANSACTION_STATUS_LABELS,
  type TransactionStatus,
} from "@/lib/constants/products";
import { type Order } from "@/lib/api/endpoints";

const DatePicker = dynamic(() => import("react-multi-date-picker"), {
  ssr: false,
});

type Transaction = {
  id: string;
  date: string;
  productType: string;
  productLabel: string;
  status: TransactionStatus;
  amount: number;
  details: string;
};

const tableStyles = {
  tableClassName: "min-w-[960px] w-full border border-gray-200",
  headerRowClassName: "bg-gray-100",
  headerCellClassName:
    "px-4 py-3 text-sm font-semibold text-gray-700 border border-gray-200",
  bodyRowClassName: "hover:bg-gray-50 transition-colors",
  bodyCellClassName:
    "px-4 py-3 text-sm text-gray-800 border border-gray-200 whitespace-nowrap",
};

const buildDetails = (order: Order) => {
  const action = order.product_type?.startsWith("buy") ? "خرید" : "فروش";
  const product = getProductLabel(order.product_type);
  const amountLabel =
    typeof order.amount === "number"
      ? `${order.amount.toLocaleString("fa-IR")} عدد`
      : "";
  const priceLabel =
    typeof order.total_price === "number"
      ? `- مبلغ ${order.total_price.toLocaleString("fa-IR")} تومان`
      : "";

  return `${action} ${amountLabel} ${product} ${priceLabel}`.trim();
};

const normalizeOrders = (orders: Order[]): Transaction[] =>
  orders.map((order) => ({
    id: order.order_number || String(order.id),
    date: order.created_at || order.updated_at || new Date().toISOString(),
    productType: order.product_type,
    productLabel: getProductLabel(order.product_type),
    status: (order.status as TransactionStatus) || "pending",
    amount: Number(order.total_price) || 0,
    details: buildDetails(order),
  }));

export default function TransactionsHistoryPage() {
  const [startDate, setStartDate] = useState<DateObject | null>(null);
  const [endDate, setEndDate] = useState<DateObject | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<
    TransactionStatus | "all"
  >("all");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [filteredTransactions, setFilteredTransactions] = useState<Transaction[]>(
    []
  );
  const { orders: ordersData, loading, error, fetchOrders } = useOrdersData();
  const [calendar, setCalendar] = useState<any>(null);
  const [locale, setLocale] = useState<any>(null);
  const printWindowRef = useRef<Window | null>(null);

  useEffect(() => {
    // Load calendar/locale only on the client to avoid SSR issues
    import("react-date-object/calendars/persian").then((mod) =>
      setCalendar(mod.default)
    );
    import("react-date-object/locales/persian_fa").then((mod) =>
      setLocale(mod.default)
    );
  }, []);

  const formatJalali = useMemo(
    () =>
      new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        year: "numeric",
        month: "long",
        day: "2-digit",
      }),
    []
  );

  const toDate = (value: DateObject | null) => value?.toDate() ?? null;

  const applyFilters = useCallback(
    (items: Transaction[]) => {
      const start = toDate(startDate);
      const end = toDate(endDate);

      return items.filter((tx) => {
        const txDate = new Date(tx.date);
        const endOfDay =
          end &&
          new Date(
            end.getFullYear(),
            end.getMonth(),
            end.getDate(),
            23,
            59,
            59,
            999
          );

        if (start && txDate < start) return false;
        if (endOfDay && txDate > endOfDay) return false;
        if (selectedProduct !== "all" && tx.productType !== selectedProduct)
          return false;
        if (selectedStatus !== "all" && tx.status !== selectedStatus)
          return false;

        return true;
      });
    },
    [endDate, selectedProduct, selectedStatus, startDate]
  );

  const handleSearch = useCallback(async () => {
    try {
      const orders = await fetchOrders({
        status:
          selectedStatus === "all" || selectedStatus === "expired"
            ? undefined
            : (selectedStatus as Order["status"]),
        productType: selectedProduct === "all" ? undefined : selectedProduct,
      });

      const normalized = orders.length ? normalizeOrders(orders) : [];
      setTransactions(normalized);
      setFilteredTransactions(applyFilters(normalized));
    } catch (err) {
      setTransactions([]);
      setFilteredTransactions([]);
    }
  }, [applyFilters, fetchOrders, selectedProduct, selectedStatus]);

  const renderDatePicker = (
    value: DateObject | null,
    onChange: (date: DateObject | null) => void,
    placeholder: string
  ) => {
    if (!calendar || !locale) {
      return (
        <div className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-500">
          در حال بارگذاری تقویم...
        </div>
      );
    }

    return (
      <DatePicker
        value={value}
        onChange={(val) => onChange((val as DateObject) || null)}
        calendar={calendar as any}
        locale={locale as any}
        calendarPosition="bottom-right"
        format="YYYY/MM/DD"
        inputClass="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-300"
        containerClassName="w-full"
        placeholder={placeholder}
      />
    );
  };

  const productOptions = useMemo(() => {
    const availableProducts =
      transactions.length > 0
        ? Array.from(new Set(transactions.map((tx) => tx.productType)))
        : PRODUCT_TYPES;

    return [
      { value: "all", label: "همه کالاها" },
      ...availableProducts.map((value) => ({
        value,
        label: getProductLabel(value),
      })),
    ];
  }, [transactions]);

  const orderColumns: TableColumn<OrderRow>[] = useMemo(
    () => [
      { key: "id", header: "شناسه", align: "right" },
      { key: "productLabel", header: "محصول", align: "right" },
      {
        key: "amount",
        header: "تعداد",
        align: "center",
        render: (row) => row.amount.toLocaleString("fa-IR"),
      },
      {
        key: "totalPrice",
        header: "مبلغ کل",
        align: "center",
        render: (row) => `${row.totalPrice.toLocaleString("fa-IR")} تومان`,
      },
      {
        key: "status",
        header: "وضعیت",
        align: "center",
        render: (row) => (
          <span
            className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-xs font-bold ${
              TRANSACTION_STATUS_BADGE_CLASSES[row.status] || "bg-gray-100 text-gray-700"
            }`}
          >
            {TRANSACTION_STATUS_LABELS[row.status] ?? row.status}
          </span>
        ),
      },
      {
        key: "createdAt",
        header: "تاریخ ثبت",
        align: "right",
        render: (row) => formatJalali.format(new Date(row.createdAt)),
      },
    ],
    [formatJalali]
  );

  const filteredOrders = useMemo(() => {
    if (selectedProduct === "all") return ordersData;
    return ordersData.filter((order) => order.productType === selectedProduct);
  }, [ordersData, selectedProduct]);

  const buildInvoiceHtml = useCallback(() => {
    const totalPrice = filteredOrders.reduce(
      (sum, order) => sum + (Number(order.totalPrice) || 0),
      0
    );

    const rowsHtml = filteredOrders
      .map(
        (row, idx) => `
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:center">${idx + 1}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:center">${row.id}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:right">${row.productLabel}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:center">${row.amount.toLocaleString("fa-IR")}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:center">${row.totalPrice.toLocaleString("fa-IR")} تومان</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:center">${TRANSACTION_STATUS_LABELS[row.status] ?? row.status}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:center">${formatJalali.format(new Date(row.createdAt))}</td>
          </tr>
        `
      )
      .join("");

    return `
      <html lang="fa" dir="rtl">
        <head>
          <title>صورتحساب معاملات</title>
          <style>
            body { font-family: sans-serif; background: #f8fafc; color: #0f172a; padding: 20px; }
            h1 { margin-bottom: 8px; }
            .meta { font-size: 12px; color: #475569; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; background: #fff; }
            th { background: #f1f5f9; padding: 10px; border:1px solid #e5e7eb; font-size: 13px; text-align: center; }
            td { font-size: 12px; }
            .summary { margin-top: 12px; font-weight: 700; }
          </style>
        </head>
        <body>
          <h1>صورتحساب معاملات</h1>
          <div class="meta">تعداد آیتم‌ها: ${filteredOrders.length.toLocaleString("fa-IR")} | مجموع مبلغ: ${totalPrice.toLocaleString("fa-IR")} تومان</div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>شناسه</th>
                <th>محصول</th>
                <th>تعداد</th>
                <th>مبلغ کل</th>
                <th>وضعیت</th>
                <th>تاریخ ثبت</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || `<tr><td colspan="7" style="padding:12px;text-align:center;">داده‌ای برای چاپ/دانلود نیست</td></tr>`}
            </tbody>
          </table>
          <div class="summary">مجموع کل: ${totalPrice.toLocaleString("fa-IR")} تومان</div>
        </body>
      </html>
    `;
  }, [filteredOrders, formatJalali]);

  const handlePrintInvoice = () => {
    const invoiceWindow = window.open("", "_blank", "width=900,height=650");
    if (!invoiceWindow) return;
    printWindowRef.current = invoiceWindow;

    const html = buildInvoiceHtml();
    invoiceWindow.document.write(html);
    invoiceWindow.document.close();
    invoiceWindow.focus();
    invoiceWindow.print();
    invoiceWindow.close();
  };

  const handleDownloadInvoice = () => {
    const html = buildInvoiceHtml();
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `invoice-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    handleSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setFilteredTransactions(applyFilters(transactions));
  }, [applyFilters, transactions]);

  const ordersPagination = usePagination(filteredOrders, { pageSize: 8 });

  return (
    <div className="min-h-screen bg-[#f5f5f5] px-4 py-6 md:px-8">
      <PageHeader title="سوابق معاملات" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-6 rounded-xl bg-white p-4 shadow-sm md:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
          <div className="flex-1 min-w-[220px]">
            <label className="mb-1 block text-sm font-semibold text-gray-800">تاریخ شروع</label>
            {renderDatePicker(startDate, setStartDate, 'انتخاب تاریخ شروع')}
          </div>
          <div className="flex-1 min-w-[220px]">
            <label className="mb-1 block text-sm font-semibold text-gray-800">تاریخ پایان</label>
            {renderDatePicker(endDate, setEndDate, 'انتخاب تاریخ پایان')}
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="mb-1 block text-sm font-semibold text-gray-800">کالا</label>
            <select
              value={selectedProduct}
              onChange={(e) => setSelectedProduct(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-300"
            >
              {productOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="mb-1 block text-sm font-semibold text-gray-800">وضعیت</label>
            <select
              value={selectedStatus}
              onChange={(e) =>
                setSelectedStatus(e.target.value as TransactionStatus | "all")
              }
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-300"
            >
              {TRANSACTION_STATUS_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full lg:w-auto">
            <button
              onClick={handleSearch}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-70"
            >
              <Search className="h-4 w-4" />
              {loading ? "در حال دریافت..." : "جستجو"}
            </button>
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
            <button
              onClick={handlePrintInvoice}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-green-700 sm:w-auto"
            >
              <Printer className="h-4 w-4" />
              <span className="whitespace-nowrap">پرینت</span>
            </button>
            <button
              onClick={handleDownloadInvoice}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-blue-700 sm:w-auto"
            >
              <Download className="h-4 w-4" />
              <span className="whitespace-nowrap">دانلود</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-xl bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-900 text-white">
              <Search className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-gray-900">نتیجه جستجو</p>
              <p className="text-xs text-gray-500">
                {filteredTransactions.length.toLocaleString("fa-IR")} معامله یافت شد
              </p>
            </div>
          </div>
          {loading && (
            <span className="text-xs font-semibold text-gray-500">در حال دریافت...</span>
          )}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h2 className="text-base font-extrabold text-gray-900">سفارش‌های کاربر</h2>
          <span className="text-xs font-semibold text-gray-500">
            {filteredOrders.length.toLocaleString("fa-IR")} مورد
          </span>
        </div>
        <DataTable
          columns={orderColumns}
          data={ordersPagination.pagedData}
          getRowKey={(row) => row.id}
          loading={loading}
          loadingText="در حال دریافت سفارش‌ها..."
          tableClassName={tableStyles.tableClassName}
          headerRowClassName={tableStyles.headerRowClassName}
          headerCellClassName={tableStyles.headerCellClassName}
          bodyRowClassName={tableStyles.bodyRowClassName}
          bodyCellClassName={tableStyles.bodyCellClassName}
          emptyText="سفارشی ثبت نشده است."
        />
        <Pagination
          page={ordersPagination.page}
          totalPages={ordersPagination.totalPages}
          totalItems={ordersPagination.totalItems}
          pageSize={ordersPagination.pageSize}
          onPageChange={ordersPagination.setPage}
          canPrev={ordersPagination.canPrev}
          canNext={ordersPagination.canNext}
        />
      </div>
    </div>
  );
}

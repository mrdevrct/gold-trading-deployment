"use client";

import { Download, Printer, Search } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import { userApi } from "@/lib/api/endpoints";

// نوع داده برای تراکنش
interface StatementTransaction {
  row: number;
  date: string;
  documentNumber?: number | string | null;
  description?: string;
  goldDebit?: number | null;
  goldCredit?: number | null;
  goldBalance?: number | null;
  moneyDebit?: number | null;
  moneyCredit?: number | null;
  moneyBalance?: number | null;
}

type DateRange =
  | "three-days"
  | "weekly"
  | "monthly"
  | "three-months"
  | "yearly";

export default function InvoicePage() {
  const [selectedDateRange, setSelectedDateRange] =
    useState<DateRange>("three-days");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [transactions, setTransactions] = useState<StatementTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const toISODate = (value: string) => {
    if (!value) return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    return date.toISOString();
  };

  const buildParams = (
    range: DateRange,
    fromValue: string,
    toValue: string
  ) => {
    const params: {
      range?: string;
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
    } = {
      page: 1,
      pageSize: 100,
    };

    const fromISO = toISODate(fromValue);
    const toISO = toISODate(toValue);

    if (fromISO && toISO) {
      params.from = fromISO;
      params.to = toISO;
      params.range = "custom";
      return params;
    }

    switch (range) {
      case "three-days":
        params.range = "3d";
        break;
      case "weekly":
        params.range = "7d";
        break;
      case "monthly":
        params.range = "30d";
        break;
      case "three-months":
        params.range = "90d";
        break;
      case "yearly": {
        const now = new Date();
        params.from = new Date(now.getFullYear(), 0, 1).toISOString();
        params.to = now.toISOString();
        params.range = "custom";
        break;
      }
      default:
        params.range = "7d";
    }

    return params;
  };

  const fetchStatement = useCallback(
    async (range: DateRange, fromValue: string, toValue: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = buildParams(range, fromValue, toValue);
        const res = await userApi.getStatement(params);

        if (res.success && res.data) {
          const items = res.data.items || [];
          setTransactions(
            items.map((item, idx) => {
              const goldBalance =
                (item as { goldBalance?: number }).goldBalance ??
                (item as { gold_balance?: number }).gold_balance ??
                null;
              const moneyBalance =
                (item as { moneyBalance?: number }).moneyBalance ??
                (item as { money_balance?: number }).money_balance ??
                null;

              return {
                row: idx + 1,
                date:
                  (item as { date?: string }).date ||
                  (item as { created_at?: string }).created_at ||
                  "",
                documentNumber:
                  (item as { documentNumber?: number }).documentNumber ??
                  (item as { document_number?: number | string }).document_number ??
                  item.id ??
                  null,
                description: (item as { description?: string }).description || "",
                goldDebit:
                  (item as { goldDebit?: number }).goldDebit ??
                  (item as { gold_debit?: number }).gold_debit ??
                  null,
                goldCredit:
                  (item as { goldCredit?: number }).goldCredit ??
                  (item as { gold_credit?: number }).gold_credit ??
                  null,
                goldBalance,
                moneyDebit:
                  (item as { moneyDebit?: number }).moneyDebit ??
                  (item as { money_debit?: number }).money_debit ??
                  null,
                moneyCredit:
                  (item as { moneyCredit?: number }).moneyCredit ??
                  (item as { money_credit?: number }).money_credit ??
                  null,
                moneyBalance,
              };
            })
          );

          if (!items.length) {
            setError("تراکنشی یافت نشد.");
          }
        } else {
          setTransactions([]);
          setError(res.message || "دریافت صورتحساب ناموفق بود.");
        }
      } catch (err) {
        setTransactions([]);
        setError(extractErrorMessage(err as ApiClientError));
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handleDateRangeChange = (range: DateRange) => {
    setSelectedDateRange(range);
    setStartDate("");
    setEndDate("");
    fetchStatement(range, "", "");
  };

  const handleSearch = () => {
    fetchStatement(selectedDateRange, startDate, endDate);
  };

  const handleDownload = () => {
    console.log("Downloading statement...");
  };

  const handlePrint = () => {
    window.print();
  };

  useEffect(() => {
    fetchStatement(selectedDateRange, startDate, endDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const formatNumber = (num: number | null): string => {
    if (num === null) return "-";
    return num.toLocaleString("fa-IR");
  };

  const balanceLabel = (value?: number | null) => {
    if (value === null || value === undefined) return "";
    return value >= 0 ? "بس" : "بد";
  };

  const columns: TableColumn<StatementTransaction>[] = useMemo(
    () => [
      {
        key: "row",
        header: "ردیف",
        align: "center",
        render: (row) => row.row.toLocaleString("fa-IR"),
      },
      {
        key: "date",
        header: "تاریخ",
        align: "center",
        render: (row) => row.date || "-",
      },
      {
        key: "documentNumber",
        header: "شماره سند",
        align: "center",
        render: (row) =>
          row.documentNumber !== null && row.documentNumber !== undefined
            ? row.documentNumber
            : "-",
      },
      {
        key: "description",
        header: "شرح",
        align: "right",
        render: (row) => row.description,
        className: "text-right whitespace-normal",
      },
      {
        key: "goldDebit",
        header: "بدهکار طلا",
        align: "center",
        render: (row) => formatNumber(row.goldDebit ?? null),
      },
      {
        key: "goldCredit",
        header: "بستانکار طلا",
        align: "center",
        render: (row) => formatNumber(row.goldCredit ?? null),
      },
      {
        key: "goldBalance",
        header: "مانده طلا (گرم)",
        align: "center",
        render: (row) => (
          <div className="flex items-center justify-center gap-1">
            <span>{formatNumber(row.goldBalance ?? null)}</span>
            <span className="text-xs font-bold">
              ({balanceLabel(row.goldBalance)})
            </span>
          </div>
        ),
      },
      {
        key: "moneyDebit",
        header: "بدهکار پول",
        align: "center",
        render: (row) => formatNumber(row.moneyDebit ?? null),
      },
      {
        key: "moneyCredit",
        header: "بستانکار پول",
        align: "center",
        render: (row) => formatNumber(row.moneyCredit ?? null),
      },
      {
        key: "moneyBalance",
        header: "مانده حساب پول",
        align: "center",
        render: (row) => (
          <div className="flex items-center justify-center gap-1">
            <span>{formatNumber(row.moneyBalance ?? null)}</span>
            <span className="text-xs font-bold">
              ({balanceLabel(row.moneyBalance)})
            </span>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="صورتحساب" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      {/* Action buttons and date range selector */}
      <div className="mb-6 rounded-xl bg-white p-4 shadow-sm md:p-5">
        <div className="flex flex-col gap-4">
          {/* Top row: Print, Download buttons and Date range tabs */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Date range tabs */}
            <div className="flex flex-row-reverse gap-0 bg-gray-100 rounded-lg p-1 overflow-x-auto">
              <button
                onClick={() => handleDateRangeChange("yearly")}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  selectedDateRange === "yearly"
                    ? "bg-gray-800 text-white"
                    : "bg-transparent text-gray-700 hover:bg-gray-200"
                }`}
              >
                سالانه
              </button>
              <button
                onClick={() => handleDateRangeChange("three-months")}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  selectedDateRange === "three-months"
                    ? "bg-gray-800 text-white"
                    : "bg-transparent text-gray-700 hover:bg-gray-200"
                }`}
              >
                سه ماهه
              </button>
              <button
                onClick={() => handleDateRangeChange("monthly")}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  selectedDateRange === "monthly"
                    ? "bg-gray-800 text-white"
                    : "bg-transparent text-gray-700 hover:bg-gray-200"
                }`}
              >
                ماهانه
              </button>
              <button
                onClick={() => handleDateRangeChange("weekly")}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  selectedDateRange === "weekly"
                    ? "bg-gray-800 text-white"
                    : "bg-transparent text-gray-700 hover:bg-gray-200"
                }`}
              >
                هفتگی
              </button>
              <button
                onClick={() => handleDateRangeChange("three-days")}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  selectedDateRange === "three-days"
                    ? "bg-gray-800 text-white"
                    : "bg-transparent text-gray-700 hover:bg-gray-200"
                }`}
              >
                سه روزه
              </button>
            </div>
            {/* Print and Download buttons */}
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-3 lg:flex-row lg:gap-3">
              <button
                onClick={handlePrint}
                className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white px-4 sm:px-6 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-sm sm:text-base"
              >
                <Printer size={18} />
                <span className="whitespace-nowrap">پرینت</span>
              </button>
              <button
                onClick={handleDownload}
                className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white px-4 sm:px-6 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-sm sm:text-base"
              >
                <Download size={18} />
                <span className="whitespace-nowrap">دانلود</span>
              </button>
            </div>
          </div>

          {/* Bottom row: Date inputs and Search button */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="date"
              placeholder="تاریخ پایان"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-700 placeholder-gray-400"
            />
            <input
              type="date"
              placeholder="تاریخ شروع"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-700 placeholder-gray-400"
            />
            <button
              onClick={handleSearch}
              className="w-full sm:w-auto bg-gray-900 hover:bg-gray-800 text-white px-4 sm:px-6 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-sm sm:text-base"
            >
              <Search size={18} />
              <span className="whitespace-nowrap">جستجو</span>
            </button>
          </div>
        </div>
      </div>
      {/* Transaction Table */}
      <div className="bg-white rounded-lg shadow-md overflow-hidden">
        <DataTable
          columns={columns}
          data={transactions}
          loading={loading}
          loadingText="در حال دریافت صورتحساب..."
          tableClassName="min-w-[1100px] w-full border border-gray-200"
          headerRowClassName="bg-gray-100"
          headerCellClassName="px-4 py-3 text-sm font-bold text-gray-900 border border-gray-200"
          bodyRowClassName="hover:bg-gray-50 transition-colors"
          bodyCellClassName="px-4 py-3 text-sm text-gray-800 border border-gray-200 whitespace-nowrap"
          emptyText="تراکنشی یافت نشد."
        />
      </div>
    </div>
  );
}

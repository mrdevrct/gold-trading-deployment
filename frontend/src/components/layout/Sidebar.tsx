"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Box,
  ChevronDown,
  FileText,
  History,
  Receipt,
  Settings2,
  ShoppingBag,
  User,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore, useUIStore } from "@/store";

type MenuItem = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
  children?: Array<{ label: string; href: string }>;
};

const baseItems: MenuItem[] = [
  {
    label: "خرید / فروش",
    icon: ShoppingBag,
    href: "/dashboard",
  },
  {
    label: "سفارش‌ها",
    icon: FileText,
    href: "/dashboard/orders",
  },
  {
    label: "سوابق معاملات",
    icon: History,
    href: "/dashboard/transactions",
  },
  {
    label: "صورتحساب",
    icon: Receipt,
    href: "/dashboard/invoice",
  },
  {
    label: "پروفایل",
    icon: User,
    href: "/dashboard/profile",
  },
];

const adminItems: MenuItem[] = [
  {
    label: "داشبورد ادمین",
    icon: Box,
    href: "/dashboard/admin",
  },
  {
    label: "سفارش‌های کاربران",
    icon: FileText,
    href: "/dashboard/admin/orders",
  },
  {
    label: "کاربران",
    icon: Users,
    href: "/dashboard/admin/users",
  },
  {
    label: "قیمت‌ها",
    icon: Receipt,
    children: [
      {
        label: "نمای کلی",
        href: "/dashboard/admin/prices",
      },
      {
        label: "تاریخچه",
        href: "/dashboard/admin/prices/history",
      },
    ],
  },
  {
    label: "صف پردازش",
    icon: History,
    href: "/dashboard/admin/queue",
  },
  {
    label: "تنظیمات معاملات",
    icon: Settings2,
    href: "/dashboard/admin/trading",
  },
  {
    label: "آمار سیستم",
    icon: Activity,
    children: [
      {
        label: "نمای کلی",
        href: "/dashboard/admin/stats/overview",
      },
      {
        label: "سفارش‌ها",
        href: "/dashboard/admin/stats/orders",
      },
      {
        label: "درآمد",
        href: "/dashboard/admin/stats/revenue",
      },
      {
        label: "کاربران",
        href: "/dashboard/admin/stats/users",
      },
    ],
  },
  {
    label: "افزونه‌ها",
    icon: Settings2,
    href: "/dashboard/admin/extensions",
  },
  {
    label: "اعلان‌ها",
    icon: Bell,
    href: "/dashboard/admin/notifications",
  },
  {
    label: "لاگ‌ها",
    icon: FileText,
    href: "/dashboard/admin/logs",
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { sidebarOpen, setSidebarOpen } = useUIStore();
  const userRole = useAuthStore((s) => s.user?.role);
  const isAdminRole = userRole === "admin" || userRole === "super_admin";

  // State for tracking expanded accordion items
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  // Load expanded state from localStorage on mount and auto-expand active accordions
  useEffect(() => {
    const stored = localStorage.getItem("sidebar-expanded");
    const initialState: Record<string, boolean> = {};

    if (stored) {
      try {
        Object.assign(initialState, JSON.parse(stored));
      } catch {
        // Ignore parse errors
      }
    }

    // Auto-expand accordion if a child route is active
    const allItems = isAdminRole ? [...baseItems, ...adminItems] : baseItems;
    allItems.forEach((item) => {
      if (item.children && isChildActive(item.children)) {
        initialState[item.label] = true;
      }
    });

    setExpandedItems(initialState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save expanded state to localStorage when it changes
  useEffect(() => {
    localStorage.setItem("sidebar-expanded", JSON.stringify(expandedItems));
  }, [expandedItems]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    // Close sidebar on mobile when clicking a link
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    // Use router.push to ensure navigation works
    router.push(href);
  };

  const handleFormSubmit = () => {
    // Close sidebar on mobile when submitting form
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  const toggleAccordion = (label: string) => {
    setExpandedItems((prev) => ({
      ...prev,
      [label]: !prev[label],
    }));
  };

  const handleAccordionKeyDown = (
    e: React.KeyboardEvent,
    label: string
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleAccordion(label);
    }
  };

  const isChildActive = (children: MenuItem["children"]) => {
    if (!children) return false;
    return children.some((child) => pathname?.startsWith(child.href));
  };

  return (
    <>
      {/* Backdrop overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden transition-opacity duration-300"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed right-0 top-0 h-screen w-80 max-w-[85vw] md:w-64 bg-gray-800 text-gray-100 flex flex-col z-50 shadow-2xl transition-transform duration-300 ease-in-out ${
          sidebarOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Logo */}
        <div className="flex justify-center items-center py-3 md:py-4 border-b border-gray-700 relative">
          <img src="/images/logo.webp" alt="" className="w-20 md:w-28 h-auto" />
          {/* Close Button - Mobile Only */}
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden absolute left-3 p-2 text-gray-300 hover:text-white hover:bg-gray-700 rounded-lg transition-colors touch-manipulation"
            aria-label="بستن منو"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Menu Items */}
        <nav className="flex-1 px-2 md:px-4 py-3 md:py-4 space-y-1 overflow-y-auto">
          {[baseItems, isAdminRole ? adminItems : []].map((group, idx) =>
            group.map((item, itemIdx) => {
              const Icon = item.icon;
              const isLastOfBaseGroup =
                isAdminRole && idx === 0 && itemIdx === group.length - 1;

              // Accordion item (has children)
              if (item.children) {
                const isExpanded = expandedItems[item.label] ?? false;
                const hasActiveChild = isChildActive(item.children);
                const baseClasses =
                  "flex items-center justify-between px-3 py-3.5 md:py-3 rounded-lg transition-colors touch-manipulation min-h-[48px] md:min-h-0 cursor-pointer";
                const activeClasses = hasActiveChild
                  ? "bg-gray-700 text-gray-50"
                  : "text-gray-300 hover:bg-gray-700 hover:text-gray-100 active:bg-gray-700";

                return (
                  <React.Fragment key={item.label}>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleAccordion(item.label)}
                      onKeyDown={(e) => handleAccordionKeyDown(e, item.label)}
                      className={`${baseClasses} ${activeClasses}`}
                    >
                      <span className="text-sm font-medium">{item.label}</span>
                      <div className="flex items-center gap-2">
                        <Icon className="w-5 h-5 shrink-0" />
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </div>
                    </div>

                    {/* Accordion Children */}
                    {isExpanded && (
                      <div className="mr-3 space-y-1 border-r border-gray-700 pr-1">
                        {item.children.map((child) => {
                          const isActive = pathname?.startsWith(child.href);
                          const childBaseClasses =
                            "flex items-center px-3 py-2.5 md:py-2 rounded-lg transition-colors touch-manipulation text-sm";
                          const childActiveClasses = isActive
                            ? "bg-gray-600 text-gray-50 font-medium"
                            : "text-gray-400 hover:bg-gray-700 hover:text-gray-200 active:bg-gray-700";

                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={(e) => handleLinkClick(e, child.href)}
                              className={`${childBaseClasses} ${childActiveClasses}`}
                            >
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}

                    {isLastOfBaseGroup && (
                      <div className="my-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase text-gray-500">
                        <span className="flex-1 h-px bg-gray-700" />
                        <span className="text-[10px] tracking-wide">ادمین</span>
                        <span className="flex-1 h-px bg-gray-700" />
                      </div>
                    )}
                  </React.Fragment>
                );
              }

              // Regular item (no children)
              const isActive =
                item.href === "/"
                  ? pathname === item.href
                  : pathname?.startsWith(item.href ?? "");
              const baseClasses =
                "flex items-center justify-between px-3 py-3.5 md:py-3 rounded-lg transition-colors touch-manipulation min-h-[48px] md:min-h-0";
              const activeClasses = isActive
                ? "bg-gray-700 text-gray-50"
                : "text-gray-300 hover:bg-gray-700 hover:text-gray-100 active:bg-gray-700";

              return (
                <React.Fragment key={item.href}>
                  <Link
                    href={item.href ?? "#"}
                    onClick={(e) => item.href && handleLinkClick(e, item.href)}
                    className={`${baseClasses} ${activeClasses}`}
                  >
                    <span className="text-sm font-medium">{item.label}</span>
                    <Icon className="w-5 h-5 shrink-0" />
                  </Link>
                  {isLastOfBaseGroup && (
                    <div className="my-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase text-gray-500">
                      <span className="flex-1 h-px bg-gray-700" />
                      <span className="text-[10px] tracking-wide">ادمین</span>
                      <span className="flex-1 h-px bg-gray-700" />
                    </div>
                  )}
                </React.Fragment>
              );
            })
          )}
        </nav>

        {/* Logout Button at Bottom */}
        <div className="mt-auto px-2 md:px-4 py-3 md:py-4 border-t border-gray-700">
          <form action="/logout" method="POST" onSubmit={handleFormSubmit}>
            <button
              type="submit"
              className="flex items-center justify-between w-full px-3 py-3.5 md:py-3 rounded-lg text-red-200 hover:text-white hover:bg-red-700 active:bg-red-700 transition-colors touch-manipulation"
            >
              <span className="text-sm font-medium">خروج</span>
              <X className="w-5 h-5 shrink-0" />
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}

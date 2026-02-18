import React from "react";

type Props = {
  title?: string;
  className?: string;
};

// بخش هدر صفحه سوابق معاملات با خط زرد اکسانت
export default function PageHeader({
  title = "سوابق معاملات",
  className = "",
}: Props) {
  return (
    <div className={`w-full ${className}`}>
      <h1 className="text-2xl md:text-3xl font-extrabold text-gray-900 tracking-tight">
        {title}
      </h1>
      <div className="mt-3 h-[3px] w-28 md:w-36 rounded-full bg-[#ffc107]" />
    </div>
  );
}

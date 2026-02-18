'use client';

import { Menu, User as UserIcon } from 'lucide-react';
import { format, getDay } from 'date-fns-jalali';
import React, { useEffect, useState } from 'react';

import { useAuthStore, useUIStore } from '@/store';

const dayNames = ['یکشنبه', 'دوشنبه', 'سه\u200cشنبه', 'چهارشنبه', 'پنج\u200cشنبه', 'جمعه', 'شنبه'];
const monthNames = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

export default function Header() {
  const [currentTime, setCurrentTime] = useState(new Date());
  const { toggleSidebar } = useUIStore();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const dayOfWeek = getDay(currentTime);
  const dayName = dayNames[dayOfWeek];
  const day = format(currentTime, 'd');
  const monthIndex = parseInt(format(currentTime, 'M')) - 1;
  const monthName = monthNames[monthIndex] || format(currentTime, 'MMMM');
  const time = format(currentTime, 'HH:mm:ss');

  const userLabel = isAuthenticated
    ? user?.full_name || user?.username || user?.phone || 'کاربر'
    : 'مهمان';

  return (
    <div className="w-full bg-bg-header py-4 px-4 flex justify-between items-center">
      <div className="flex items-center gap-4">
        <button
          onClick={toggleSidebar}
          className="cursor-pointer hover:opacity-80 transition-opacity"
          aria-label="Toggle sidebar"
        >
          <Menu />
        </button>
        <p>
          {dayName} {day} {monthName} / {time}
        </p>
      </div>

      <div className="flex items-center gap-2 bg-white/10 border border-white/20 text-white px-3 py-2 rounded-lg backdrop-blur-sm">
        <UserIcon className="w-4 h-4 opacity-80" />
        <span className="text-sm font-medium">{userLabel}</span>
      </div>
    </div>
  );
}

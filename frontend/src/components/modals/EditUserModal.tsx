'use client'

import React, { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { Edit, X, Save } from 'lucide-react'
import { adminApi, type UpdateUserRequest } from '@/lib/api/admin'
import type { User } from '@/types'
import { config } from '@/lib/config'

interface EditUserModalProps {
  isOpen: boolean
  user: User | null
  onClose: () => void
  onSuccess: (updatedUser: User) => void
}

export default function EditUserModal({ isOpen, user, onClose, onSuccess }: EditUserModalProps) {
  const [formData, setFormData] = useState({
    full_name: '',
    role: 'user' as 'user' | 'vip' | 'admin' | 'super_admin',
    user_fee_percent: '',
    daily_limit: '',
    transaction_limit: '',
    is_active: true,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (user && isOpen) {
      setFormData({
        full_name: user.full_name || '',
        role: user.role,
        user_fee_percent:
          typeof user.user_fee === 'number'
            ? String(Math.round(user.user_fee * 10000) / 100) // 2 decimals
            : '',
        daily_limit: user.daily_limit?.toString() || '',
        transaction_limit: user.transaction_limit?.toString() || '',
        is_active: user.is_active,
      })
      setError(null)
    }
  }, [user, isOpen])

  const formatNumber = (value: string) => {
    const num = value.replace(/,/g, '')
    if (!num) return ''
    return parseInt(num).toLocaleString('fa-IR')
  }

  const handleUpdate = async () => {
    if (!user) return

    try {
      setSaving(true)
      setError(null)

      const percentRaw = formData.user_fee_percent.trim()
      const percentValue =
        percentRaw === ''
          ? undefined
          : Number(percentRaw.replace(/,/g, '').replace(/%/g, ''))

      if (percentValue !== undefined) {
        if (!Number.isFinite(percentValue) || percentValue < 0 || percentValue > 100) {
          setError('کارمزد کاربر باید بین 0 تا 100 درصد باشد')
          setSaving(false)
          return
        }
      }

      const updateData: UpdateUserRequest = {
        full_name: formData.full_name || undefined,
        role: formData.role,
        user_fee: percentValue !== undefined ? percentValue / 100 : undefined,
        daily_purchase_limit: formData.daily_limit
          ? parseInt(formData.daily_limit.replace(/,/g, ''))
          : undefined,
        transaction_limit: formData.transaction_limit
          ? parseInt(formData.transaction_limit.replace(/,/g, ''))
          : undefined,
        is_active: formData.is_active,
      }

      const response = await adminApi.updateUser(user.id, updateData)

      if (response.success && response.data) {
        onSuccess(response.data)
        toast.success('تغییرات کاربر ذخیره شد')
        onClose()
      } else {
        setError(response.message || 'خطا در به‌روزرسانی کاربر')
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'خطا در به‌روزرسانی کاربر'
      setError(message)
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen || !user) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Edit className="w-5 h-5 text-slate-600" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900">ویرایش کاربر</h2>
              <p className="text-sm text-slate-500">{user.username}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-md hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5 text-slate-600" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-5">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              {error}
            </div>
          )}

          {/* Full Name */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              نام کامل
            </label>
            <input
              type="text"
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md focus:border-yellow-500 focus:ring-2 focus:ring-yellow-200 outline-none transition-all text-slate-900"
              placeholder="نام کامل کاربر"
            />
          </div>

          {/* Role */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              سطح کاربری
            </label>
            <select
              value={formData.role}
              onChange={(e) =>
                setFormData({ ...formData, role: e.target.value as typeof formData.role })
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-md focus:border-yellow-500 focus:ring-2 focus:ring-yellow-200 outline-none transition-all text-slate-900 bg-white"
            >
              {Object.entries(config.userRoles).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ))}
            </select>
          </div>

          {/* User Fee */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              کارمزد کاربر (%)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={formData.user_fee_percent}
              onChange={(e) => {
                const value = e.target.value.replace(/,/g, '')
                if (value === '' || /^\d+(\.\d{0,2})?$/.test(value)) {
                  setFormData({ ...formData, user_fee_percent: value })
                }
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md focus:border-yellow-500 focus:ring-2 focus:ring-yellow-200 outline-none transition-all text-slate-900"
              placeholder="مثلاً 0.2 برای 0.2%"
            />
            <p className="mt-1 text-xs text-slate-500">
              این مقدار درصد است (0 تا 100). در بک‌اند به صورت 0 تا 1 ذخیره می‌شود.
            </p>
          </div>

          {/* Daily Limit */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              محدودیت روزانه (تومان)
            </label>
            <input
              type="text"
              value={formData.daily_limit}
              onChange={(e) => {
                const value = e.target.value.replace(/,/g, '')
                if (value === '' || /^\d+$/.test(value)) {
                  setFormData({ ...formData, daily_limit: value })
                }
              }}
              onBlur={(e) => {
                if (e.target.value) {
                  setFormData({ ...formData, daily_limit: formatNumber(e.target.value) })
                }
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md focus:border-yellow-500 focus:ring-2 focus:ring-yellow-200 outline-none transition-all text-slate-900"
              placeholder="محدودیت روزانه (خالی = بدون محدودیت)"
            />
            <p className="mt-1 text-xs text-slate-500">برای حذف محدودیت، فیلد را خالی بگذارید</p>
          </div>


          {/* Is Active */}
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="is_active"
              checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
              className="w-4 h-4 text-yellow-500 border-slate-300 rounded focus:ring-yellow-500 focus:ring-1"
            />
            <label htmlFor="is_active" className="text-sm font-medium text-slate-700 cursor-pointer">
              کاربر فعال است
            </label>
          </div>

          {/* Read-only Info */}
          <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">نام کاربری:</span>
              <span className="text-slate-800 font-medium">{user.username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">شماره تلفن:</span>
              <span className="text-slate-800 font-medium">{user.phone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">وضعیت تایید:</span>
              <span className={`font-medium ${user.is_verified ? 'text-green-600' : 'text-red-600'}`}>
                {user.is_verified ? '✓ تایید شده' : '✗ تایید نشده'}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-slate-200 bg-slate-50">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-slate-600 border border-slate-300 rounded-md hover:bg-slate-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            انصراف
          </button>
          <button
            onClick={handleUpdate}
            disabled={saving}
            className="px-4 py-2 bg-yellow-500 text-white rounded-md hover:bg-yellow-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {saving ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-black"></div>
                <span>در حال ذخیره...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>ذخیره تغییرات</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

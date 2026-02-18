/* eslint-disable @typescript-eslint/no-explicit-any */
'use client'

import React, { useState, useEffect } from 'react'
import { Edit, X, Save } from 'lucide-react'
import { adminApi } from '@/lib/api/admin'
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

      const updateData = {
        full_name: formData.full_name || undefined,
        role: formData.role,
        daily_limit: formData.daily_limit ? parseInt(formData.daily_limit.replace(/,/g, '')) : undefined,
        transaction_limit: formData.transaction_limit ? parseInt(formData.transaction_limit.replace(/,/g, '')) : undefined,
        is_active: formData.is_active,
      }

      const response = await adminApi.updateUser(user.id, updateData)

      if (response.success && response.data) {
        onSuccess(response.data)
        onClose()
      } else {
        setError(response.message || 'خطا در به‌روزرسانی کاربر')
      }
    } catch (err: any) {
      setError(err.message || 'خطا در به‌روزرسانی کاربر')
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen || !user) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-6 border-b-2 border-gray-200 bg-gradient-to-r from-yellow-400 to-yellow-500">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-black/10 rounded-xl">
              <Edit className="w-6 h-6 text-black" />
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-black">ویرایش کاربر</h2>
              <p className="text-sm text-black/70">{user.username}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-black/10 rounded-xl transition-colors"
          >
            <X className="w-6 h-6 text-black" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6">
          {error && (
            <div className="p-4 bg-gradient-to-r from-red-100 to-red-50 border-2 border-red-300 rounded-2xl text-red-700 shadow-lg">
              {error}
            </div>
          )}

          {/* Full Name */}
          <div>
            <label className="block text-sm font-bold text-black mb-2">
              نام کامل
            </label>
            <input
              type="text"
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500/20 outline-none transition-all text-black"
              placeholder="نام کامل کاربر"
            />
          </div>

          {/* Role */}
          <div>
            <label className="block text-sm font-bold text-black mb-2">
              سطح کاربری
            </label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500/20 outline-none transition-all text-black bg-white"
            >
              {Object.entries(config.userRoles).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ))}
            </select>
          </div>

          {/* Daily Limit */}
          <div>
            <label className="block text-sm font-bold text-black mb-2">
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
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500/20 outline-none transition-all text-black"
              placeholder="محدودیت روزانه (خالی = بدون محدودیت)"
            />
            <p className="mt-1 text-xs text-black/50">برای حذف محدودیت، فیلد را خالی بگذارید</p>
          </div>

          {/* Transaction Limit */}
          <div>
            <label className="block text-sm font-bold text-black mb-2">
              محدودیت معامله (تومان)
            </label>
            <input
              type="text"
              value={formData.transaction_limit}
              onChange={(e) => {
                const value = e.target.value.replace(/,/g, '')
                if (value === '' || /^\d+$/.test(value)) {
                  setFormData({ ...formData, transaction_limit: value })
                }
              }}
              onBlur={(e) => {
                if (e.target.value) {
                  setFormData({ ...formData, transaction_limit: formatNumber(e.target.value) })
                }
              }}
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500/20 outline-none transition-all text-black"
              placeholder="محدودیت معامله (خالی = بدون محدودیت)"
            />
            <p className="mt-1 text-xs text-black/50">برای حذف محدودیت، فیلد را خالی بگذارید</p>
          </div>

          {/* Is Active */}
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="is_active"
              checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
              className="w-5 h-5 text-yellow-500 border-gray-300 rounded focus:ring-yellow-500 focus:ring-2"
            />
            <label htmlFor="is_active" className="text-sm font-bold text-black cursor-pointer">
              کاربر فعال است
            </label>
          </div>

          {/* Read-only Info */}
          <div className="pt-4 border-t-2 border-gray-200 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-black/60">نام کاربری:</span>
              <span className="text-black font-medium">{user.username}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-black/60">شماره تلفن:</span>
              <span className="text-black font-medium">{user.phone}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-black/60">وضعیت تایید:</span>
              <span className={`font-medium ${user.is_verified ? 'text-green-600' : 'text-red-600'}`}>
                {user.is_verified ? '✓ تایید شده' : '✗ تایید نشده'}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 p-6 border-t-2 border-gray-200 bg-gray-50">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-6 py-3 bg-gray-200 text-black font-bold rounded-xl hover:bg-gray-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            انصراف
          </button>
          <button
            onClick={handleUpdate}
            disabled={saving}
            className="px-6 py-3 bg-gradient-to-r from-yellow-400 to-yellow-500 text-black font-bold rounded-xl hover:from-yellow-500 hover:to-yellow-600 shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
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


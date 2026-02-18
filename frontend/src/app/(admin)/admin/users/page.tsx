'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Edit, Search, Users as UsersIcon } from 'lucide-react'
import { adminApi } from '@/lib/api/admin'
import type { User } from '@/types'
import { config } from '@/lib/config'
import EditUserModal from '@/components/EditUserModal'

// داده‌های تستی کاربران
const mockUsers: User[] = [
  {
    id: 1,
    username: 'ahmad_rezaei',
    full_name: 'احمد رضایی',
    phone: '09123456789',
    role: 'user',
    vip_tier: null,
    is_active: true,
    is_verified: true,
    daily_limit: 50000000,
    transaction_limit: 10000000,
    created_at: '2024-01-15T10:00:00Z',
    updated_at: '2024-01-20T10:00:00Z',
  },
  {
    id: 2,
    username: 'sara_mohammadi',
    full_name: 'سارا محمدی',
    phone: '09129876543',
    role: 'vip',
    vip_tier: 'gold',
    vip_discount: 5,
    is_active: true,
    is_verified: true,
    daily_limit: 200000000,
    transaction_limit: 50000000,
    created_at: '2023-12-10T10:00:00Z',
    updated_at: '2024-01-18T10:00:00Z',
  },
  {
    id: 3,
    username: 'ali_karimi',
    full_name: 'علی کریمی',
    phone: '09121112233',
    role: 'user',
    vip_tier: null,
    is_active: true,
    is_verified: false,
    daily_limit: 30000000,
    transaction_limit: 5000000,
    created_at: '2024-02-01T10:00:00Z',
    updated_at: '2024-02-01T10:00:00Z',
  },
  {
    id: 4,
    username: 'fatemeh_ahmadi',
    full_name: 'فاطمه احمدی',
    phone: '09134445566',
    role: 'vip',
    vip_tier: 'platinum',
    vip_discount: 10,
    is_active: true,
    is_verified: true,
    daily_limit: null,
    transaction_limit: null,
    created_at: '2023-11-05T10:00:00Z',
    updated_at: '2024-01-25T10:00:00Z',
  },
  {
    id: 5,
    username: 'reza_nouri',
    full_name: 'رضا نوری',
    phone: '09137778899',
    role: 'user',
    vip_tier: null,
    is_active: false,
    is_verified: true,
    daily_limit: 20000000,
    transaction_limit: 3000000,
    created_at: '2024-01-20T10:00:00Z',
    updated_at: '2024-02-05T10:00:00Z',
  },
  {
    id: 6,
    username: 'maryam_sadeghi',
    full_name: 'مریم صادقی',
    phone: '09135556677',
    role: 'vip',
    vip_tier: 'silver',
    vip_discount: 3,
    is_active: true,
    is_verified: true,
    daily_limit: 100000000,
    transaction_limit: 20000000,
    created_at: '2023-10-15T10:00:00Z',
    updated_at: '2024-01-30T10:00:00Z',
  },
  {
    id: 7,
    username: 'hossein_amiri',
    full_name: 'حسین امیری',
    phone: '09128889900',
    role: 'user',
    vip_tier: null,
    is_active: true,
    is_verified: true,
    daily_limit: null,
    transaction_limit: null,
    created_at: '2024-02-10T10:00:00Z',
    updated_at: '2024-02-10T10:00:00Z',
  },
  {
    id: 8,
    username: 'zahra_hashemi',
    full_name: 'زهرا هاشمی',
    phone: '09132223344',
    role: 'vip',
    vip_tier: 'gold',
    vip_discount: 5,
    is_active: true,
    is_verified: true,
    daily_limit: 150000000,
    transaction_limit: 30000000,
    created_at: '2023-09-20T10:00:00Z',
    updated_at: '2024-01-15T10:00:00Z',
  },
]

export default function UsersManagementPage() {
  const router = useRouter()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)

  useEffect(() => {
    fetchUsers()
  }, [])

  const fetchUsers = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await adminApi.getUsers()
      if (response.success && response.data) {
        setUsers(response.data.users)
      } else {
        // در صورت خطا از داده‌های تستی استفاده می‌کنیم
        console.warn('Using mock data due to API error:', response.message)
        setUsers(mockUsers)
      }
    } catch (err) {
      // در صورت خطا از داده‌های تستی استفاده می‌کنیم
      console.warn('Using mock data due to API error:', err)
      setUsers(mockUsers)
    } finally {
      setLoading(false)
    }
  }

  const filteredUsers = users.filter((user) => {
    const searchLower = searchTerm.toLowerCase()
    return (
      user.username?.toLowerCase().includes(searchLower) ||
      user.full_name?.toLowerCase().includes(searchLower) ||
      user.phone?.includes(searchTerm)
    )
  })

  const getRoleLabel = (role: string) => {
    return config.userRoles[role as keyof typeof config.userRoles]?.label || role
  }

  const handleEdit = (user: User) => {
    setSelectedUser(user)
    setIsEditModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsEditModalOpen(false)
    setSelectedUser(null)
  }

  const handleUpdateSuccess = (updatedUser: User) => {
    setUsers(users.map(user => 
      user.id === updatedUser.id 
        ? { ...user, ...updatedUser }
        : user
    ))
  }



  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-bg">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-400 mx-auto"></div>
          <p className="mt-4 text-black">در حال بارگذاری...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-7xl mx-auto bg-bg min-h-screen">
      {/* Header Section */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-3 bg-gradient-to-br from-yellow-400 to-yellow-500 rounded-2xl shadow-lg">
            <UsersIcon className="w-7 h-7 text-black" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold text-black mb-1">
              مدیریت کاربران
            </h1>
            <p className="text-black/60 text-sm">مدیریت و ویرایش اطلاعات کاربران سیستم</p>
          </div>
        </div>
      </div>

 

      {error && (
        <div className="mb-6 p-4 bg-gradient-to-r from-red-100 to-red-50 border-2 border-red-300 rounded-2xl text-red-700 shadow-lg animate-pulse">
          {error}
        </div>
      )}

      {/* Users Table Card */}
      <div className="bg-white backdrop-blur-sm rounded-lg shadow-md border-2 border-white/30 overflow-hidden hover:shadow-yellow-500/20 transition-all duration-300">
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className="bg-gradient-to-r from-custom-blue to-custom-blue/80">
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  ID
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  نام کاربری
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  نام کامل
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  شماره تلفن
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  سطح کاربری
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  محدودیت روزانه
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  محدودیت معامله
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  وضعیت
                </th>
                <th className="px-6 py-4 text-right text-sm font-bold text-black uppercase tracking-wider">
                  عملیات
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="p-4 bg-gray-100 rounded-full">
                        <UsersIcon className="w-8 h-8 text-gray-400" />
                      </div>
                      <p className="text-black/60 font-medium">
                        {searchTerm ? 'نتیجه‌ای یافت نشد' : 'کاربری یافت نشد'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user, index) => (
                  <tr 
                    key={user.id} 
                    className="hover:bg-gradient-to-r hover:from-yellow-50/50 hover:to-transparent transition-all duration-300 group"
                    style={{ animationDelay: `${index * 50}ms` }}
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-bold text-black/70">
                        #{user.id}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-bold text-black group-hover:text-yellow-600 transition-colors">
                        {user.username}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-black/80 font-medium">
                        {user.full_name || <span className="text-black/40">-</span>}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-black/80 font-medium">
                        {user.phone}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-full bg-gradient-to-r from-yellow-400 to-yellow-500 text-black shadow-md hover:shadow-lg transition-shadow">
                        {getRoleLabel(user.role)}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-black/80 font-medium">
                        {user.daily_limit ? (
                          <span className="text-yellow-600 font-semibold">{user.daily_limit.toLocaleString('fa-IR')} تومان</span>
                        ) : (
                          <span className="text-black/40">بدون محدودیت</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-black/80 font-medium">
                        {user.transaction_limit ? (
                          <span className="text-yellow-600 font-semibold">{user.transaction_limit.toLocaleString('fa-IR')} تومان</span>
                        ) : (
                          <span className="text-black/40">بدون محدودیت</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-full shadow-md transition-all ${
                          user.is_active
                            ? 'bg-gradient-to-r from-green-500 to-green-600 text-white hover:shadow-green-500/50'
                            : 'bg-gradient-to-r from-red-500 to-red-600 text-white hover:shadow-red-500/50'
                        }`}
                      >
                        {user.is_active ? '✓ فعال' : '✗ غیرفعال'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <button
                        onClick={() => handleEdit(user)}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white font-bold rounded-xl hover:from-green-600 hover:to-green-700 shadow-md hover:shadow-lg transition-all duration-300 transform hover:scale-105"
                      >
                        <Edit className="w-4 h-4" />
                        ویرایش
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stats Card */}
      <div className="mt-6 flex items-center justify-between">
        <div className="flex items-center gap-2 px-4 py-2 bg-white/80 backdrop-blur-sm rounded-xl shadow-md border border-white/30">
          <UsersIcon className="w-5 h-5 text-yellow-500" />
          <span className="text-sm text-black/70 font-medium">
            تعداد کل: <span className="font-bold text-black text-lg">{filteredUsers.length}</span> کاربر
          </span>
        </div>
      </div>

      {/* Edit User Modal */}
      <EditUserModal
        isOpen={isEditModalOpen}
        user={selectedUser}
        onClose={handleCloseModal}
        onSuccess={handleUpdateSuccess}
      />
    </div>
  )
}


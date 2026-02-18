"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PageHeader from "@/components/shared/PageHeader";
import useAuth from "@/hooks/useAuth";
import authApi from "@/lib/api/auth";
import { userApi } from "@/lib/api/endpoints";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import type { User } from "@/types/auth";
import type { UserProfile } from "@/lib/api/types/user";

type ProfileForm = Pick<User, "full_name" | "phone" | "username">;

interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export default function Page() {
  const { user, displayName } = useAuth();

  const initialProfile: ProfileForm = useMemo(
    () => ({
      full_name: (user?.full_name as string) || displayName || "",
      phone: (user?.phone as string) || "",
      username: (user?.username as string) || "",
    }),
    [user, displayName]
  );

  const [profileForm, setProfileForm] = useState<ProfileForm>(initialProfile);
  const [passwordForm, setPasswordForm] = useState<PasswordForm>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [profileData, setProfileData] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setProfileForm(initialProfile);
  }, [initialProfile]);

  const fetchProfile = useCallback(async () => {
    setLoadingProfile(true);
    setErrorMessage(null);

    try {
      const res = await userApi.getProfile();
      if (res.success && res.data) {
        setProfileData(res.data);
        setProfileForm({
          full_name: res.data.full_name || "",
          phone: res.data.phone || "",
          username: res.data.username || "",
        });
      } else {
        setErrorMessage(res.message || "دریافت پروفایل امکان‌پذیر نشد.");
      }
    } catch (error) {
      setErrorMessage(extractErrorMessage(error as ApiClientError));
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    setErrorMessage(null);
    setSavingProfile(true);

    const trimmedPhone = profileForm.phone?.trim();
    const payload = {
      full_name: profileForm.full_name?.trim() || null,
      phone: trimmedPhone || undefined,
    };

    userApi
      .updateProfile(payload)
      .then((res) => {
        if (res.success) {
          setProfileMessage(res.message || "پروفایل به‌روزرسانی شد");
          if (res.data) {
            setProfileData(res.data as unknown as UserProfile);
            setProfileForm({
              full_name: res.data.full_name || "",
              phone: res.data.phone || "",
              username: res.data.username || "",
            });
          }
        } else {
          setErrorMessage(res.message || "به‌روزرسانی پروفایل ناموفق بود.");
        }
      })
      .catch((err) => {
        setErrorMessage(extractErrorMessage(err as ApiClientError));
      })
      .finally(() => setSavingProfile(false));
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      alert("رمز عبور جدید و تکرار آن یکسان نیست.");
      return;
    }
    setPasswordMessage(null);
    setErrorMessage(null);
    setChangingPassword(true);

    authApi
      .changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      })
      .then((res) => {
        if (res.success) {
          setPasswordMessage(res.message || "رمز عبور با موفقیت تغییر کرد");
          setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        } else {
          setErrorMessage(res.message || "تغییر رمز عبور ناموفق بود.");
        }
      })
      .catch((err) => {
        setErrorMessage(extractErrorMessage(err as ApiClientError));
      })
      .finally(() => setChangingPassword(false));
  };

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="پروفایل کاربری" className="mb-4 md:mb-6" />

      {errorMessage && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
          {errorMessage}
        </div>
      )}
      {(profileMessage || passwordMessage) && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {profileMessage || passwordMessage}
        </div>
      )}

      <div className="grid gap-4 md:gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4 md:space-y-6">
          <div className="rounded-2xl bg-white shadow-sm border border-gray-100 p-4 md:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">اطلاعات کاربر</h2>
                <p className="text-sm text-gray-500 mt-1">
                  نام کامل و شماره تماس خود را ویرایش کنید.
                </p>
              </div>
            </div>

            <form className="space-y-4" onSubmit={handleProfileSubmit}>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-800">نام کامل</label>
                  <Input
                    placeholder="نام و نام خانوادگی"
                    value={profileForm.full_name ?? ""}
                    disabled={loadingProfile || savingProfile}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, full_name: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-800">نام کاربری</label>
                  <Input
                    placeholder="نام کاربری"
                    value={profileForm.username}
                    disabled
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, username: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-800">شماره موبایل</label>
                  <Input
                    placeholder="مثال: 09xxxxxxxxx"
                    value={profileForm.phone}
                    disabled={loadingProfile || savingProfile}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-800">ایمیل (اختیاری)</label>
                  <Input placeholder="مثال: user@email.com" disabled />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" className="px-6" disabled={savingProfile || loadingProfile}>
                  {savingProfile ? "در حال ذخیره..." : "ذخیره تغییرات"}
                </Button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl bg-white shadow-sm border border-gray-100 p-4 md:p-6">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-gray-900">تغییر رمز عبور</h2>
              <p className="text-sm text-gray-500 mt-1">
                برای امنیت بیشتر از رمز عبور قوی استفاده کنید.
              </p>
            </div>

            <form className="space-y-4" onSubmit={handlePasswordSubmit}>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-800">رمز عبور فعلی</label>
                <Input
                  type="password"
                  placeholder="******"
                  value={passwordForm.currentPassword}
                  disabled={changingPassword}
                  onChange={(e) =>
                    setPasswordForm((prev) => ({
                      ...prev,
                      currentPassword: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-800">رمز عبور جدید</label>
                  <Input
                  type="password"
                  placeholder="******"
                  value={passwordForm.newPassword}
                  disabled={changingPassword}
                  onChange={(e) =>
                    setPasswordForm((prev) => ({
                      ...prev,
                      newPassword: e.target.value,
                    }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-800">تکرار رمز عبور جدید</label>
                  <Input
                  type="password"
                  placeholder="******"
                  value={passwordForm.confirmPassword}
                  disabled={changingPassword}
                  onChange={(e) =>
                    setPasswordForm((prev) => ({
                      ...prev,
                      confirmPassword: e.target.value,
                    }))
                    }
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" className="px-6" variant="secondary" disabled={changingPassword}>
                  {changingPassword ? "در حال تغییر..." : "تغییر رمز عبور"}
                </Button>
              </div>
            </form>
          </div>
        </div>

        <div className="space-y-4 md:space-y-6">
          <div className="rounded-2xl bg-white shadow-sm border border-gray-100 p-4 md:p-6">
            <h3 className="text-base font-bold text-gray-900">خلاصه حساب</h3>
            <div className="mt-4 space-y-3 text-sm text-gray-700">
              <div className="flex items-center justify-between">
                <span className="text-gray-600">نام کامل:</span>
                <span className="font-semibold text-gray-900">
                  {profileData?.full_name || profileForm.full_name || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">شماره موبایل:</span>
                <span className="font-semibold text-gray-900">
                  {profileData?.phone || profileForm.phone || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">نام کاربری:</span>
                <span className="font-semibold text-gray-900">
                  {profileData?.username || profileForm.username || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">وضعیت حساب:</span>
                <span className="font-semibold text-gray-900">
                  {profileData?.is_active === false ? "غیرفعال" : "فعال"}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-yellow-50 to-white border border-yellow-100 p-4 md:p-6">
            <h3 className="text-base font-bold text-gray-900">راهنمای امنیت</h3>
            <ul className="mt-3 space-y-2 text-sm text-gray-700 list-disc pr-4">
              <li>از رمز عبور یکتا و طولانی استفاده کنید.</li>
              <li>اطلاعات ورود خود را با کسی به اشتراک نگذارید.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

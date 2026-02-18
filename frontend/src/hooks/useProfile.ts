"use client";

import { useCallback, useEffect, useState } from "react";

import { userApi, type UserProfile } from "@/lib/api/endpoints";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";

interface UseProfileResult {
  profile: UserProfile | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export default function useProfile(): UseProfileResult {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async (isInitial = false) => {
    try {
      isInitial ? setLoading(true) : setRefreshing(true);
      setError(null);

      const res = await userApi.getProfile();
      if (res.success && res.data) {
        setProfile(res.data);
      } else {
        setProfile(null);
        setError(res.message || "دریافت پروفایل ناموفق بود.");
      }
    } catch (err) {
      setProfile(null);
      setError(extractErrorMessage(err as ApiClientError));
    } finally {
      isInitial ? setLoading(false) : setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile(true);
  }, [fetchProfile]);

  return {
    profile,
    loading,
    refreshing,
    error,
    refresh: () => fetchProfile(false),
  };
}

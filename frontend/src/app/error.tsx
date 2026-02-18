"use client";

import { useEffect } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log the error to an error reporting service
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-card p-8 text-center border border-gray-100">
        <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6">
          <AlertTriangle className="w-8 h-8 text-red-500" />
        </div>

        <h2 className="text-2xl font-bold text-gray-900 mb-2">
          خطایی رخ داده است
        </h2>

        <p className="text-gray-500 mb-8">
          متاسفانه در پردازش درخواست شما مشکلی پیش آمده است. لطفا دوباره تلاش
          کنید.
        </p>

        <div className="flex flex-col gap-3">
          <Button onClick={reset} className="w-full gap-2" size="lg">
            <RefreshCw className="w-4 h-4" />
            تلاش مجدد
          </Button>

          <Link href="/" className="w-full">
            <Button variant="outline" className="w-full gap-2" size="lg">
              <Home className="w-4 h-4" />
              بازگشت به خانه
            </Button>
          </Link>
        </div>

        {process.env.NODE_ENV === "development" && (
          <div className="mt-8 p-4 bg-gray-50 rounded-lg text-right dir-ltr overflow-auto max-h-40 text-xs text-gray-600 font-mono">
            {error.message}
          </div>
        )}
      </div>
    </div>
  );
}

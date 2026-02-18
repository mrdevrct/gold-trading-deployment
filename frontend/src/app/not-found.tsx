import Link from "next/link";
import { FileQuestion, Home } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-card p-8 text-center border border-gray-100">
        <div className="w-16 h-16 bg-yellow-50 rounded-full flex items-center justify-center mx-auto mb-6">
          <FileQuestion className="w-8 h-8 text-yellow-500" />
        </div>

        <h2 className="text-2xl font-bold text-gray-900 mb-2">
          صفحه مورد نظر یافت نشد
        </h2>

        <p className="text-gray-500 mb-8">
          متاسفانه صفحه‌ای که به دنبال آن هستید وجود ندارد یا حذف شده است.
        </p>

        <Link href="/" className="w-full block">
          <Button className="w-full gap-2" size="lg">
            <Home className="w-4 h-4" />
            بازگشت به صفحه اصلی
          </Button>
        </Link>
      </div>
    </div>
  );
}

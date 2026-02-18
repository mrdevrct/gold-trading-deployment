# 🏆 Gold Trading Backend System

سیستم کامل خرید و فروش لحظه‌ای طلا و سکه با پشتیبانی WebSocket، Extension Management، VIP System و امنیت پیشرفته.

## ✨ ویژگی‌های اصلی

### 🔐 امنیت
- **HMAC Signature Verification** با Nonce و Timestamp
- **JWT Authentication** با Access و Refresh Tokens
- **CSRF Protection** برای تمام عملیات‌های حساس
- **Rate Limiting** با Redis
- **Password Hashing** با bcrypt (12 rounds)
- **Replay Attack Prevention** با Nonce tracking

### 📊 قیمت‌گذاری
- دریافت قیمت از 5 منبع مختلف
- انتخاب خودکار بهترین قیمت
- Cache کردن قیمت‌ها در Redis (TTL: 15s)
- محاسبه قیمت نهایی با کارمزدها و تخفیفات VIP

### 🛒 مدیریت سفارشات
- صف سفارشات با Redis Queue
- پردازش همزمان چند سفارش
- Timeout و Expiration handling
- Retry mechanism
- وضعیت لحظه‌ای سفارشات

### 💎 سیستم VIP
- 5 سطح VIP (Bronze → Diamond)
- محاسبه خودکار سطح VIP
- تخفیفات پلکانی
- پیشرفت به سطح بعدی

### 🔌 WebSocket Channels
1. **Price Updates** - Extension → Backend
2. **Order Execution** - Backend → Extension
3. **Order Status** - Extension → Backend
4. **Notifications** - Backend → Frontend

### 🎯 Extension Management
- احراز هویت Extension با HMAC
- Health monitoring
- Heartbeat mechanism
- Load balancing

## 🏗️ معماری سیستم

## 🐳 راه‌اندازی با Docker
1. در همین پوشه `backend` یک فایل `.env` بر پایه `.env.docker.example` بسازید و مقادیر امنیتی را عوض کنید.
2. از همین پوشه اجرا کنید:  
   `docker compose up -d --build`  (فقط Postgres و Redis بالا می‌آیند)
3. سرویس‌ها:  
   - `gold-trading-postgres` روی پورت 5433 → دیتابیس (حجم روی `postgres_data`)  
   - `gold-trading-redis` روی پورت 6380 → کش/صف (حجم روی `redis_data`)
4. برای توقف و پاک کردن کانتینرها:  
   `docker compose down` (با `-v` برای حذف حجم‌ها)

## 📲 اعلان پیامکی ورود
بعد از هر ورود موفق، سیستم یک پیام الگو محور از طریق سرویس ایران‌پیامک برای کاربر ارسال می‌کند.  
این قابلیت فقط زمانی فعال است که متغیرهای محیطی مرتبط تنظیم شده باشند؛ در غیر این صورت، بدون ایجاد خطا نادیده گرفته می‌شود.

### متغیرهای محیطی مربوط به پیامک
```env
SMS_ENABLED=true                         # فعال/غیرفعال کردن سرویس پیامک
SMS_API_KEY=YOUR_IRANPAYAMAK_API_KEY    # Api-Key دریافت‌شده از پنل
SMS_LINE_NUMBER=5000XXXXXXXXXX          # شماره خط الگو
SMS_LOGIN_PATTERN_CODE=9a96ddlurotu0t2  # کد پترن ورود
SMS_NUMBER_FORMAT=english               # english یا persian (پیش‌فرض english)
SMS_LOGIN_ATTRIBUTE_MAP=var:username,var2:login_time
SMS_TIMEZONE=Asia/Tehran                # تعیین تایم‌زون جهت ثبت زمان ورود در پیام
SMS_REQUEST_TIMEOUT=8000                # زمان تایم‌اوت درخواست (میلی‌ثانیه)
```

### نگاشت مقادیر الگو
`SMS_LOGIN_ATTRIBUTE_MAP` تعیین می‌کند هر کلید الگو (مثل `var` یا `var2`) از چه مقداری پر شود.  
مقادیر پشتیبانی‌شده عبارت‌اند از:

- `username`
- `full_name`
- `phone`
- `ip`
- `login_time` (به‌صورت تاریخ/ساعت محلی)
- `user_agent`

نمونه بالا مقدار `var` را با نام کاربری و `var2` را با زمان ورود پر می‌کند. در صورت نیاز به متن ثابت، فقط مقدار دلخواه را بنویسید (مثلاً `var3:ورود موفق`).

## 📈 تنظیمات Observability (پیشنهادی)
برای مانیتور دقیق مسیر داغ قیمت و هشدار سریع رگرشن‌ها:

```env
OBSERVABILITY_ENABLED=true
OBSERVABILITY_FLUSH_MS=15000
OBS_ALERT_HANDLE_UPDATE_MS_AVG=80
OBS_ALERT_HANDLE_UPDATE_MS_MAX=250
OBS_ALERT_WS_DISCONNECTS=10
OBS_ALERT_GET_PRICES_PER_MIN=300
OBS_ALERT_BATCH_SIZE=30
OBS_ALERT_STAGE_FETCH_STATE_MS_MAX=80
OBS_ALERT_STAGE_CACHE_MS_MAX=80
OBS_ALERT_STAGE_NOTIFY_QUEUE_MS_MAX=80
OBS_ALERT_STAGE_EXTENSION_ACTIVITY_MS_MAX=120
OBS_ALERT_EVENT_LOOP_LAG_MAX_MS=120
EVENT_LOOP_MONITOR_ENABLED=true
EVENT_LOOP_MONITOR_INTERVAL_MS=10000
EVENT_LOOP_MONITOR_RESOLUTION_MS=20
EVENT_LOOP_LAG_WARN_MS=120
PRICE_HISTORY_FLUSH_MS=250
PRICE_HISTORY_MAX_BATCH=100
```

این مقادیر برای شروع مناسب‌اند و بهتر است بر اساس ترافیک واقعی production/staging کالیبره شوند.

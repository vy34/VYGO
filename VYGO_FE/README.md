# VYGO Frontend

Bản đồ thư mục, nơi tìm từng chức năng và quy tắc đặt component dùng chung: [ARCHITECTURE.md](ARCHITECTURE.md).

React + TypeScript strict + Vite. Hướng dẫn đầy đủ: [README dự án](../README.md).

Font, thang cỡ chữ, độ đậm và màu sắc toàn ứng dụng được quản lý trong [theme.css](src/shared/styles/theme.css), nạp một lần từ `main.tsx`. CSS thành phần dùng biến `--vygo-text-*`, `--vygo-title-*`, `--vygo-brand`, `--vygo-ink` và các biến nền/viền/trạng thái. Sửa file này để cập nhật giao diện đồng bộ; xem [hướng dẫn theme](../DOC/verification/SHARED-THEME.md).

Chạy local:

```powershell
npm ci
npm run dev
```

Máy tính mở http://localhost:5174; điện thoại cùng Wi-Fi mở `http://<IP-máy-tính>:5174` (Vite in địa chỉ Network khi chạy). Backend mặc định http://localhost:5278; Vite proxy `/api` và `/health` đến Backend. Để `VITE_API_BASE_URL` trống khi dùng điện thoại qua LAN. Dùng `.env.local` theo `.env.example` nếu cần đổi địa chỉ.

```powershell
npm run typecheck
npm run build
```

Đã có trang chủ, `/register`, `/login`, `/buyer`, `/seller`, `/admin`, chuyển Việt/Anh và route guards. Access token chỉ lưu trong bộ nhớ; frontend tự refresh qua cookie HttpOnly, không lưu token vào localStorage/sessionStorage. Trang kiểm tra kết nối của bước 01 nằm ở `/system` (Development).

Trang tổng quan `/` gồm nội dung giới thiệu, bộ lọc giải pháp theo người mua/người bán, chuyển luồng giao dịch, khám phá L0–L3, FAQ và menu mobile. Nội dung được tách tại `src/shared/i18n/overviewMessages.ts`; CSS riêng ở `src/features/overview/styles/overview.css`. Các CTA đăng ký truyền role Buyer/Seller qua query để chọn sẵn biểu mẫu.

Đã có `/suppliers`, `/suppliers/:id` và `/seller/profile`: danh bạ với bộ lọc/sắp xếp/phân trang/danh sách/lưới, xem hồ sơ công khai và Seller tạo/sửa/lưu nháp/công khai hồ sơ. API lấy dữ liệu SQL thực, không tự thêm doanh nghiệp mẫu. Metadata bộ lọc được lấy từ Backend; trạng thái loading/rỗng/lỗi và modal bộ lọc mobile đã có. Các query bộ lọc nằm trong URL để chia sẻ và tải lại.

Giao diện hỗ trợ Việt/Anh trên mobile và desktop. Sản phẩm, RFQ và giao dịch sẽ triển khai tiếp theo.

## Cài VYGO lên màn hình chính

Triển khai toàn bộ thư mục `dist` qua HTTPS. Giữ các tệp `manifest.webmanifest` và `pwa/*.png` ở đường dẫn gốc tương ứng, cùng cấu hình định tuyến và API của bản web.

- **Android** — Mở VYGO bằng Chrome, nhấn menu ⋮, chọn **Cài đặt và tạo lối tắt** rồi chọn **Cài đặt**. [Hướng dẫn của Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)
- **iPhone** — Mở VYGO bằng Safari, chọn **Chia sẻ** → **Thêm vào Màn hình chính**, bật **Mở dưới dạng ứng dụng web** nếu có, rồi nhấn **Thêm**. [Hướng dẫn của Apple](https://support.apple.com/vi-vn/guide/iphone/iphea86e5236/ios)

Biểu tượng VYGO mở trang chủ trong cửa sổ riêng. Các thao tác cần API vẫn cần kết nối mạng.

## Build APK Android

APK chứa bản build React, có biểu tượng VYGO trong danh sách ứng dụng Android và mở bằng WebView của hệ thống. Giao diện lấy từ APK, còn `/api` và `/health` đi tới origin đã cấu hình để giữ phiên đăng nhập cùng origin với giao diện.

Cần JDK 17, Android SDK Platform 35, Build Tools 35.0.0 và các gói npm đã cài. Đặt `JAVA_HOME` và `ANDROID_HOME` trỏ tới bộ công cụ tương ứng. Từ `VYGO_FE`, build APK thử trên Windows bằng các lệnh sau.

```powershell
npm ci
Set-Location android
.\gradlew.bat :app:assembleDebug '-PvygoWebOrigin=http://<IP-máy-tính>:5174'
```

Thay `<IP-máy-tính>` bằng IP LAN của máy đang chạy Vite và API. Điện thoại cần truy cập được địa chỉ này qua Wi-Fi. Với Android Emulator, origin mặc định là `http://10.0.2.2:5174`. APK nằm ở `.local/vygo-android-build/app/outputs/apk/debug/app-debug.apk` tính từ gốc dự án và dùng mã ứng dụng `vn.vygo.app.debug`.

APK debug lưu địa chỉ tại thời điểm build. Khi IP Wi-Fi của máy tính đổi, dùng địa chỉ Network mới do Vite in ra để build và cài lại APK. Chế độ USB bên dưới dùng địa chỉ cố định qua `adb reverse`.

Bản release yêu cầu `-PvygoWebOrigin=https://<tên-miền>` trỏ tới máy chủ có API tại `/api`. Cấu hình việc ký phát hành bằng khóa của chủ ứng dụng khi cần phân phối.

### Run qua USB từ VS Code

Mở thư mục gốc VYGO trong VS Code. Cắm một điện thoại Android qua USB, bật **Gỡ lỗi USB** và cho phép máy tính kết nối. Trong **Run and Debug**, chọn **Run VYGO on Android (USB)** rồi nhấn nút ▶ hoặc `F5`.

Lệnh tự build APK debug, cập nhật bản cài và mở VYGO trên điện thoại. `adb reverse` chuyển cổng `5174` về máy tính, nên các màn hình gọi API cần Vite và backend đang chạy trên máy tính cùng với kết nối USB. Có thể chạy cùng quy trình từ thư mục gốc bằng `node VYGO_FE/android/run-on-device.mjs`.

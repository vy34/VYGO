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

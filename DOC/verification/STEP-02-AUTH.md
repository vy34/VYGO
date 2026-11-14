# Kiểm tra bước 02 — Xác thực và phân quyền

Ngày: 09/11/2026. Môi trường: Windows, Node 22.20, .NET 8 target / SDK 9.0.302, SQL Server TCP, Chrome headless.

## Kết quả

- Frontend TypeScript strict + Vite production build: đạt.
- Backend Debug build: đạt, 0 warning/error. Release build và 25 integration tests: đạt, không skip.
- Migration `20261109093140_AddAuthenticationSessions`: đã áp dụng vào database VYGO.
- Dependency npm sau khi chọn React Router 7.18.5: audit báo 0 vulnerability tại thời điểm cài đặt.

## Integration tests

25 trường hợp xUnit kiểm tra: đăng ký Buyer/Seller và quyền API; từ chối Admin/role lạ hoặc chèn roles/userId; mật khẩu yếu/tên rỗng/email trùng không phân biệt hoa thường; anonymous/forged/expired JWT; dữ liệu /me không lộ mật khẩu; lockout sau 5 lần sai; HttpOnly cookie và refresh rotation; phát hiện token replay thu hồi phiên; logout chặn bearer/refresh và lặp an toàn; thiếu CSRF ở bốn POST auth; password/refresh hash trong SQL; Admin provisioning và chặn nâng quyền buyer cũ; tách phiên các thiết bị; hết hạn phiên; rate limit 429.

Mỗi fixture tạo database `VYGO_AuthTests_<guid>`, kiểm tra đúng database trước khi migrate/xóa và tự xóa sau tests. Không dùng dữ liệu VYGO cho tests.

## Trình duyệt qua LAN

Kiểm tra bằng Chrome truy cập IP Wi-Fi `192.168.1.5:5173`; API phục vụ từ database UI test riêng `VYGO_AuthUiTests_<guid>`.

| Luồng | Kết quả |
| --- | --- |
| Form trống và nhập lại mật khẩu sai | Lỗi đúng trường |
| Chuyển Anh khi form có lỗi | Dịch lỗi, giữ giá trị nhập |
| Đăng ký Buyer | Tự đăng nhập, vào /buyer, dữ liệu từ API |
| Protected API trả 401 (mô phỏng tại browser) | Tự refresh đúng một lần và retry thành công |
| Reload trang riêng | Refresh cookie giữ phiên |
| Browser storage | Không có token trong localStorage/sessionStorage; document.cookie không đọc refresh token |
| Buyer mở /seller | Chuyển trang 403 |
| Đăng xuất rồi mở /buyer | Chuyển đăng nhập |
| Sai mật khẩu / email trùng | Hiển thị lỗi server đúng ngôn ngữ |
| Đăng nhập | Trở lại khu vực được bảo vệ |
| Đăng ký Seller | Vào /seller đúng vai trò |
| Mất mạng lúc login rồi thử lại | Giữ dữ liệu form và đăng nhập được khi kết nối trở lại |
| Mobile 375px và desktop 1440px | Không tràn ngang, đủ label và nút thao tác |
| JavaScript | Không có uncaught exception |

Ảnh local (ignored): `.local/auth-login-desktop.png`, `.local/auth-register-mobile.png`, `.local/auth-buyer-mobile.png`, `.local/auth-seller-desktop.png`.

## Giới hạn

Chưa thử trên điện thoại vật lý, chưa deploy hosting và chưa chạy GitHub Actions từ xa. Chưa có xác minh email, quên mật khẩu/MFA hoặc các module seller/product/trading. Không tạo tài khoản Admin mặc định trong VYGO; dùng script nhập ẩn mật khẩu khi người vận hành cần cấp Admin.

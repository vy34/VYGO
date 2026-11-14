# Thông báo yêu cầu đăng nhập

Ngày: 09/11/2026.

Khách mở `/account`, `/buyer`, `/seller`, `/seller/profile` hoặc `/admin` sẽ thấy hộp thoại yêu cầu đăng nhập sau khi kiểm tra phiên. Nội dung riêng không được mount trước khi xác thực. Khách có thể đăng nhập, tạo tài khoản hoặc quay về `/suppliers`; đóng bằng nút X/Escape cũng tiếp tục xem công khai.

Luồng đăng nhập/đăng ký giữ pathname, query và hash của trang đã chọn. Chuyển qua lại giữa hai form không làm mất đích; đích Seller chọn sẵn vai trò Seller khi tạo tài khoản. Đường dẫn ngoài ứng dụng, đường dẫn dùng backslash, đường dẫn bị chuẩn hóa thành `//...` và trang auth bị từ chối. Sau xác thực, route vẫn kiểm tra vai trò; không tự gửi lại giao dịch.

## Kiểm tra

- `npm run build`: đạt (TypeScript và Vite production build).
- Chrome headless với API fixture: hộp thoại cho khách; focus ban đầu vào đăng nhập; Tab/Shift+Tab ở trong hộp thoại; Escape, nút X và tiếp tục xem đều về danh sách công khai.
- Màn hình 1440, 768, 375, 320 px: hộp thoại nằm trong viewport, không tràn ngang.
- Đăng nhập sai giữ đích; đăng nhập thành công trả về đúng query/hash; chuyển đăng nhập ↔ đăng ký giữ đích và vai trò Seller; nút tạo tài khoản chọn Buyer mặc định ở `/account`.
- Tiếng Việt/Anh hoạt động; không có JavaScript exception. Khi khách hủy hộp thoại không có POST nghiệp vụ.
- Các tình huống URL đích không hợp lệ và đích hợp lệ đã được kiểm tra trực tiếp với helper thực tế.

Script kiểm tra cục bộ: `.local/login-required-browser-smoke.mjs`. Ảnh minh họa: `.local/login-required-mobile.png`. Kiểm tra UI dùng API giả lập trong phiên Chrome riêng; không tạo user/giao dịch trong SQL. Không thay đổi Backend nên không chạy lại bộ integration tests SQL của các bước trước.

## Phạm vi

Đây là chốt xác thực cho các route riêng đang có. Module sản phẩm/PurchaseRequest/RFQ chưa được triển khai; các hành động mua/gửi yêu cầu tương lai phải đặt trong route được bảo vệ theo ADR-0002. Việc xem danh sách và hồ sơ nhà cung cấp hiện vẫn công khai.

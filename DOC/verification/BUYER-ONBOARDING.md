# Buyer onboarding sau đăng ký

> Cập nhật 10/11/2026: luồng đã chuyển sang lưu API/SQL, giao diện dùng chung và kiểm tra theo [ADR-0004](../decisions/ADR-0004-onboarding-verification.md). Các ghi chép bên dưới là kết quả giai đoạn frontend ban đầu, không mô tả trạng thái hiện tại. Kiểm tra mới: `node scripts/onboarding-browser-smoke.mjs`.

Luồng Buyer: đăng ký / đăng nhập → `/buyer/onboarding` nếu chưa hoàn tất → thông tin công ty → nhu cầu tìm nguồn hàng → tiêu chí xác minh → xem lại và xác nhận → đường dẫn đã chọn trước đó, hoặc `/buyer`.

Giao diện tham khảo ảnh do chủ dự án cung cấp, giữ thương hiệu VYGO, hỗ trợ tiếng Việt/Anh và màn hình nhỏ. Seller có [luồng onboarding riêng](SELLER-ONBOARDING.md); Admin giữ luồng hiện tại. Buyer đã có tài khoản nhưng chưa hoàn tất hồ sơ trong trình duyệt này cũng được đưa vào onboarding khi mở khu vực riêng.

Nhãn tài khoản là “Người mua” / “Buyer”, dùng cho cả khách trong nước và quốc tế. Nội dung không mặc định người mua đang nhập khẩu; loại hình doanh nghiệp để người dùng chọn và điều kiện giao hàng mặc định là “Theo thỏa thuận”. Khung desktop được gom về tối đa 1160px, giảm cỡ chữ/khoảng cách, ghép website và điện thoại cùng một hàng để nhìn tổng quan dễ hơn.

Màu sắc và cỡ chữ dùng chung `VYGO_FE/src/shared/styles/theme.css` với toàn ứng dụng: nền sáng `#fbfcf8`, xanh thương hiệu `#185b45`, nền sage `#f1f5ec` / `#e6eedf`, chữ `#123b2b` và viền `#cbd9c1`. Các trạng thái chọn, tiến trình, nút, lookup và khối thông tin đều dùng bảng màu này. Quy chuẩn và kiểm tra: [Theme dùng chung](SHARED-THEME.md).

Quốc gia là lookup theo mã ISO alpha-2: tìm bằng tên Việt/Anh (hỗ trợ không dấu) hoặc mã, chọn bằng chuột/bàn phím, có xóa lựa chọn và thông báo không tìm thấy. Việt Nam được đưa lên đầu danh sách. Form chỉ chấp nhận quốc gia trong danh mục, lưu mã thay vì chữ tự do và hiển thị tên theo ngôn ngữ. Bản nháp cũ có tên quốc gia khớp danh mục được chuyển về mã tương ứng.

Chọn quốc gia tự điền khu vực, đổi quốc gia cập nhật lại khu vực và xóa quốc gia sẽ xóa khu vực tương ứng. Ví dụ Việt Nam → Châu Á, Đức → Châu Âu. Người mua vẫn có thể chỉnh khu vực nếu cần; bản nháp thiếu khu vực được bổ sung từ quốc gia khi tải lại. Trung Đông là nhóm thị trường riêng; các lãnh thổ Nam Cực và đảo xa dùng “Khu vực khác”.

Tên công ty, người liên hệ và email được điền từ tài khoản đăng ký. Form kiểm tra trường bắt buộc, email, website HTTP/HTTPS và sản lượng lớn hơn 0. Bước xem lại cho phép chỉnh sửa từng nhóm; nút hoàn tất yêu cầu xác nhận và kiểm tra lại toàn bộ dữ liệu.

Phần chọn cấp xác minh dùng một thanh chọn L1–L3 gọn, với mô tả phạm vi của mức đang chọn ngay bên dưới. Điều khiển giữ ngữ nghĩa radio, hỗ trợ bàn phím và cập nhật mô tả cho trình đọc màn hình. Tên và mô tả được đồng bộ với khung xác minh trên trang giới thiệu: L1 đối chiếu cơ bản, L2 bằng chứng bổ sung, L3 tham chiếu nâng cao. Giá trị lưu vẫn là `1` / `2` / `3`, bản nháp cũ giữ nguyên lựa chọn; bản xem lại hiển thị tên cấp mới theo ngôn ngữ.

Hồ sơ và bước hiện tại được lưu bằng `localStorage`, với khóa riêng theo ID tài khoản và phiên bản schema. Dữ liệu hiện chỉ nằm trên trình duyệt, chưa có API/SQL cho hồ sơ Buyer, chưa đồng bộ giữa thiết bị và chưa áp dụng vào thuật toán tìm nhà cung cấp. Hoàn tất onboarding không cấp chứng nhận xác minh cho Buyer. Nếu trình duyệt chặn lưu trữ, giao diện báo rõ và giữ dữ liệu trong bộ nhớ phiên hiện tại.

## Kiểm tra

- `npm run build` trong `VYGO_FE`: thành công.
- `node .local/buyer-onboarding-smoke.mjs`: thành công với Chrome headless và API xác thực/workspace giả lập; không tạo tài khoản thật hay thay đổi database.
- Đăng ký Buyer từ hộp thoại yêu cầu đăng nhập mở onboarding, điền sẵn thông tin và giữ đường dẫn quay lại gồm query/hash.
- Kiểm tra trường trống, website không hợp lệ, sản lượng bằng 0 và xác nhận cuối luồng.
- Chuyển Việt/Anh giữ dữ liệu; tải lại trang giữ bước, chứng nhận và yêu cầu thẩm định đã chọn.
- Xem lại, chỉnh sửa, hoàn tất và mở lại `/buyer` không yêu cầu onboarding lần nữa trên cùng trình duyệt.
- URL quay lại bên ngoài bị loại bỏ; tài khoản khác có hồ sơ độc lập.
- Trình duyệt chặn lưu trữ vẫn hoàn tất được trong phiên hiện tại.
- Seller/Admin vào đúng workspace, không được truy cập onboarding Buyer; khách phải đăng nhập.
- Ảnh kiểm tra ở 1440px và 375px cho bước công ty, tiêu chí và xem lại: không tràn ngang; không có exception JavaScript chưa xử lý.
- Kiểm tra giao diện gọn ở 1920px/1440px: khung không vượt 1160px, nút tiếp tục bước công ty hiện trong viewport cao 900px.
- Lookup tìm “Germany” hiển thị “Đức”, lưu mã `DE`; bản nháp cũ ghi “Germany” vẫn được nhận diện. Đổi sang tiếng Anh giữ mã và đổi tên hiển thị.
- Tìm quốc gia không có trong danh sách không qua được bước tiếp theo; tìm “viet nam” không dấu và chọn bằng Enter cho phép hoàn tất hồ sơ người mua trong nước.

Script và ảnh QA nằm trong `.local/buyer-onboarding-*`. Chưa kiểm tra đăng ký với API/database thật trong lần thay đổi này.

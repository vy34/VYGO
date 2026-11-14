# Seller onboarding sau đăng ký

> Cập nhật 11/11/2026: [ADR-0006](../decisions/ADR-0006-admin-review-l1.md) yêu cầu Admin đối chiếu và phê duyệt L1. Nộp giấy tờ chỉ tạo hồ sơ chờ duyệt, không tự cấp L1. Bố cục giao diện giữ nguyên.

> Cập nhật 10/11/2026: luồng đã chuyển sang lưu API/SQL, giao diện dùng chung và kiểm tra theo [ADR-0004](../decisions/ADR-0004-onboarding-verification.md). Các ghi chép bên dưới là kết quả giai đoạn frontend ban đầu, không mô tả trạng thái hiện tại. Kiểm tra mới: `node scripts/onboarding-browser-smoke.mjs`.

Đăng ký/đăng nhập Seller chưa hoàn tất hồ sơ trong trình duyệt hiện tại → `/seller/onboarding` → thông tin doanh nghiệp → sản phẩm & năng lực → giấy phép & chứng nhận → xem lại & hoàn tất → đường dẫn nội bộ trước đó hoặc `/seller`.

Giao diện theo ảnh tham khảo do chủ dự án cung cấp, giữ logo VYGO và dùng toàn bộ màu, cỡ chữ, độ đậm từ `src/shared/styles/theme.css`. Có tiếng Việt/Anh, bố cục hai cột trên desktop và một cột trên điện thoại. Buyer dùng luồng riêng; Admin không bị yêu cầu onboarding Seller.

## Chức năng

- Điền sẵn tên công ty và email từ tài khoản. Kiểm tra tên, mã số thuế Việt Nam 10/13 chữ số, loại hình doanh nghiệp, năm thành lập, địa chỉ, email và website HTTP/HTTPS.
- Sản phẩm bắt đầu từ danh sách trống. Hộp thoại thêm/sửa có gợi ý gạo ST25, hồ tiêu, thanh long; chọn danh mục/thị trường, ảnh, quy cách, MOQ, năng lực tháng và mô tả tối đa 500 ký tự. MOQ phải dương và năng lực ít nhất bằng MOQ. Hỗ trợ nhiều sản phẩm, xóa và đổi sản phẩm chính; luôn giữ một sản phẩm chính khi danh sách còn sản phẩm.
- Hộp thoại dùng `dialog.showModal()` để quản lý focus và chặn tương tác với nền, hỗ trợ Escape, trả focus khi đóng và khóa cuộn nền. Ảnh được chọn nhưng chưa lưu sản phẩm sẽ được dọn khi hủy hộp thoại.
- Ảnh hỗ trợ PNG/JPG/WebP, tối đa 5 MB. Tài liệu hỗ trợ PDF/PNG/JPG, tối đa 15 MB mỗi tệp, không nhận tệp rỗng. Tệp có xem trước, thay và xóa.
- Bước tài liệu yêu cầu giấy ĐKKD và cam kết. Chứng nhận bổ sung có tên, số, tổ chức cấp, ngày hết hạn và tệp; mục đã thêm phải có tên, tệp và ngày hết hạn còn hiệu lực hoặc được xóa. Có gợi ý chứng nhận phổ biến và mã PUC/PHC tùy chọn.
- Xem lại có nút chỉnh từng nhóm. Hoàn tất kiểm tra lại toàn bộ dữ liệu, khả năng đọc tệp giấy phép/chứng nhận và xác nhận cuối luồng; giữ query/hash của đường dẫn quay lại. URL bên ngoài và đường dẫn onboarding quay lại bị loại bỏ.

## Lưu trữ và phạm vi

Hồ sơ/bước hiện tại lưu tại `localStorage` với khóa `vygo.seller-onboarding.v1.<userId>`; tệp lưu bằng IndexedDB `vygo.seller-files.v1`, có tiền tố ID tài khoản và kiểm tra cùng tài khoản khi đọc/xóa. Blob URL dùng để xem trước và được thu hồi khi thành phần thay đổi hoặc unmount. Bộ nhớ phiên dự phòng giữ luồng sử dụng được khi trình duyệt chặn lưu trữ và giao diện báo rõ dữ liệu có thể mất khi tải lại. Tệp đã mất khỏi thiết bị phải chọn lại trước khi tiếp tục.

Đây là onboarding phía frontend, giống phạm vi onboarding Buyer hiện tại. **Chưa có API/SQL lưu hồ sơ onboarding, sản phẩm hay giấy phép/chứng nhận; chưa gửi tài liệu đi thẩm định, chưa OCR/đối chiếu mã số thuế và không tự cấp L1–L3.** Hoàn tất không công khai hồ sơ trên danh bạ. Trang `/seller/profile` và API hồ sơ công khai hiện có vẫn là luồng riêng. Nội dung trong UI ghi rõ lưu cục bộ và chưa thẩm định; không hiển thị xác minh giả như dữ liệu mẫu trong ảnh tham khảo.

## Kiểm tra

- `npm run build`, `npm run typecheck`: thành công.
- `npm run lint`: không có lỗi; các cảnh báo React có sẵn ở những thành phần khác vẫn còn.
- `node .local/seller-onboarding-smoke.mjs`: Chrome headless, API xác thực/workspace giả lập, không sửa SQL hay tạo tài khoản thật.
- Kiểm tra chuyển hướng đăng ký, dữ liệu điền sẵn, trường thiếu/URL sai/MOQ bằng 0, thêm/sửa/chọn sản phẩm chính, đóng hộp thoại bằng Escape, tệp sai định dạng/quá lớn, chứng nhận hết hạn, xem lại/chỉnh sửa/hoàn tất.
- Khôi phục ảnh, tài liệu, chứng nhận và bước sau khi tải lại; giữ URL quay lại; loại URL bên ngoài; phân quyền Buyer/Seller/Admin và tài khoản chưa đăng nhập; dữ liệu riêng theo tài khoản.
- Tệp bị mất và trình duyệt chặn cả localStorage/IndexedDB: có thông báo, chọn lại tệp và hoàn tất được trong phiên bằng bộ nhớ dự phòng.
- Ảnh kiểm tra `.local/seller-onboarding-*`: 320, 375, 768, 1024, 1440, 1920px; không tràn ngang; không có exception JavaScript chưa xử lý.

Chưa kiểm tra đăng ký với API/database thật trong lần thay đổi này.

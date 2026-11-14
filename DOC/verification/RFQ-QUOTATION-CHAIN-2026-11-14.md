# RFQ và chuỗi báo giá — 14/11/2026

- Mỗi RFQ (đã gắn một nhà cung cấp) có một chuỗi báo giá. Không tạo báo giá độc lập thứ hai, kể cả sau khi hủy. Bản điều chỉnh chỉ được lập từ chứng từ còn được phép điều chỉnh.
- Chứng từ đã hủy chỉ đọc: không có allowedActions, không trao đổi, điều chỉnh, mở lại, phát sinh chứng từ hoặc thêm/xóa tệp. Giao diện ẩn thao tác ngay cả khi API cũ trả quyền không phù hợp; backend từ chối thay đổi. Xem lịch sử và tải tệp hiện có vẫn được phép.
- Chặn trùng tại lưu mới và đặt số, dùng khóa giao dịch workflow hiện có. Thử lại cùng request key vẫn trả về cùng chứng từ.
- Bản điều chỉnh giữ số báo giá, tăng revision. Chỉ một bản điều chỉnh đang xử lý; phát hành bản mới chuyển bản trước sang Superseded. Cam kết và chứng từ phát sinh vẫn được bảo vệ.
- Bản điều chỉnh sao chép tên bên mua/bán. Bản cũ bị thiếu tên hiển thị từ báo giá gốc, sau đó mới dùng RFQ; không thay tên đã có và không ghi lại snapshot đã phát hành khi đọc. Khi gửi bản điều chỉnh, lưu đủ tên vào chứng từ và snapshot mới.
- RFQ hiển thị riêng trạng thái mở/đóng và tiến độ gửi/nhận báo giá. Buyer không thấy ID hay liên kết bản nháp của Seller; khi Seller soạn bản điều chỉnh, Buyer vẫn mở bản đã gửi gần nhất.
- Mở chức năng lập báo giá từ RFQ đã có báo giá chuyển đến báo giá hiện có. Bộ chọn RFQ không cho lập thêm một chuỗi.
- Buyer có nút Ngừng nhận báo giá và hộp xác nhận riêng. Đóng cửa sổ chỉ đóng form. Đóng RFQ chặn phát hành và lập bản điều chỉnh; báo giá đã gửi còn hiệu lực vẫn được chấp nhận/đặt hàng.
- Không xóa hoặc gộp báo giá lịch sử. Nếu dữ liệu cũ có nhiều chuỗi trên cùng RFQ, chặn phát hành thêm một chuỗi khi chuỗi khác đang Published/Accepted.
- Không thay đổi schema, không cần migration.

## Kiểm tra

- Frontend: `npm run build` đạt (còn cảnh báo kích thước bundle hiện có).
- Backend: 88/88 kiểm thử `SalesWorkflowTests` và `RfqDocumentTests` đạt, gồm tạo đồng thời, đặt số, quyền riêng tư, revision, kế thừa/khôi phục tên hai bên, đóng RFQ, chọn báo giá đã gửi sau khi đóng, khóa báo giá/đơn hàng đã hủy, gộp đơn, tệp và thông báo.
- Các bộ dữ liệu kiểm thử cũ tạo báo giá độc lập trùng RFQ đã đổi sang RFQ riêng cùng hai bên, hoặc dùng bản điều chỉnh theo đúng mục đích kiểm tra.
- `scripts/rfq-quotation-progress-browser-smoke.mjs`: đạt với API giả lập; hai vai trò, liên kết báo giá, đóng form, hủy xác nhận, lỗi/thử lại giữ request key, ảnh desktop 1440px và mobile 375px, báo giá đã hủy không còn nút thao tác hoặc ô nhập khả dụng, không có lỗi JavaScript.
- Build kiểm thử backend vào `.local/rfq-chain-tests/bin` để tránh file của backend đang chạy bị khóa. Kiểm thử dùng database tạm của AuthApiFactory.

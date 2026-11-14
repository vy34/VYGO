# Đọc giấy phép và tra cứu tự động sau upload

Chức năng áp dụng cho tệp giấy tờ pháp lý tại bước 3 của Seller. Người dùng chọn tệp một lần; frontend tự gọi `POST /api/v1/onboarding/files/{id}/business-check`. Ảnh sản phẩm và chứng nhận tiêu chuẩn không bị coi là giấy đăng ký doanh nghiệp.

Nút chọn tệp mở hộp thoại riêng với 4 bước tải lên, OCR, tra cứu, đối chiếu. Frontend lấy tiến trình thực tế qua `GET /api/v1/onboarding/files/{id}/business-check/progress` trong khi yêu cầu kiểm tra đang chạy, không dựng phần trăm bằng bộ đếm thời gian. Tiến trình lưu trong bộ nhớ có giới hạn, hết hạn sau 10 phút; endpoint kiểm tra owner trước khi trả trạng thái. Có thể ẩn cửa sổ và mở lại từ tài liệu; kết quả chi tiết hiển thị cả dữ liệu OCR lẫn dữ liệu nguồn của từng trường.

## Cách hoạt động

- Server xác minh owner, đọc bản gốc private, chạy `scripts/document-ocr.py` bằng Python. Tesseract `vie+eng` chạy cục bộ, không gửi bản scan cho bên ngoài. PDF có text dùng text gốc; scan/ảnh được OCR. Tối đa 5 trang, giới hạn kích thước ảnh render và thời gian xử lý.
- Trích MST từ nội dung giấy tờ, ưu tiên trường có nhãn. Không dùng MST trên form hay tên tệp làm bằng chứng OCR. Nhiều MST chưa xác định được trả `AmbiguousTaxId`.
- Truy cập phiên tìm kiếm công khai tại `https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx`, lấy tham số phiên và gọi chức năng `GetSearch` như giao diện web. Tìm theo MST trước; nếu chưa có bản ghi, thử một lần bằng tên đọc từ giấy tờ. Dù tìm theo tên, chỉ lấy bản ghi có MST trùng chính xác. Không đăng nhập, giải CAPTCHA, dùng proxy hay vượt giới hạn truy cập. Khi trang thay đổi/cần xác thực/lỗi mạng, trả `LookupUnavailable`.
- So sánh MST, tên doanh nghiệp, địa chỉ trụ sở với bản ghi thật. Chuẩn hóa hoa/thường, dấu tiếng Việt, khoảng trắng và dấu câu; không dùng so khớp mờ để gắn nhãn 100%. Trường OCR thiếu không được tính là khớp. Địa chỉ có thay đổi địa giới hoặc viết tắt có thể cần kiểm tra thêm.
- Chỉ `Matched` với cả 3 trường đầy đủ, khớp mới hiển thị “Khớp 100% các trường đã đối chiếu”, kèm MST, nguồn và thời điểm. Không khẳng định giấy tờ thật, OCR xác thực pháp lý, hay đã được cơ quan nhà nước phê duyệt.
- PDF có lớp chữ lỗi mã font được OCR lại từ ảnh trang. Khi có giấy chứng nhận kèm thư công bố song ngữ, ưu tiên trang giấy chứng nhận; hỗ trợ nhãn ở dòng riêng không có dấu hai chấm. Địa chỉ chỉ loại phần dịch tiếng Anh có dấu phân cách rõ ràng; bỏ tiền tố “Số” trước số nhà khi so sánh, giữ nguyên số nhà/ngõ và địa danh. Khác số nhà vẫn là khác biệt.
- Kết quả lưu riêng trong tệp `<attachment-id>.business-check.v2.json` cạnh bản gốc private, không nằm trong wwwroot. Phiên bản mới không dùng lại kết quả của bộ tách thông tin cũ. Mỗi lần truy cập đều kiểm tra owner trước khi dùng cache. Cache 24 giờ; lỗi dịch vụ cache 1 phút. Hai worker tối đa để giới hạn tài nguyên.
- Tự động đối chiếu không thay đổi trust trực tiếp. L1/L2 vẫn theo luồng gửi hồ sơ và chính sách backend hiện tại.

## Cài đặt

Chạy `powershell -File scripts/setup-local-ocr.ps1` để cài thư viện trong `.local/ocr-runtime` và mô hình ngôn ngữ từ repo chính thức Tesseract. Đã cài ở workspace phát triển hiện tại. Python phải có trong PATH của tiến trình API; nếu cần cấu hình `Documents:Ocr:PythonPath` và `Documents:Ocr:ScriptPath` bằng user-secrets hoặc biến môi trường `Documents__Ocr__PythonPath` / `Documents__Ocr__ScriptPath`. Không cần API key OCR.

Thư viện cài cục bộ không đi cùng bản publish. Khi triển khai máy khác cần chuẩn bị Python/runtime/mô hình và chỉ rõ đường dẫn script. Xem giấy phép các phụ thuộc trước khi phân phối runtime.

## Giới hạn nguồn

Đây là bộ kết nối với giao diện tra cứu công khai, không phải API tích hợp được cam kết ổn định. Cần theo dõi thay đổi trang, tần suất và điều kiện sử dụng; khi dùng quy mô lớn nên chuyển sang kênh dữ liệu có thỏa thuận dịch vụ. Không tìm thấy bản ghi không chứng minh doanh nghiệp không tồn tại.

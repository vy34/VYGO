# Điền thông tin từ giấy tờ bằng OCR

Khi người bán chọn giấy tờ pháp lý, frontend gọi `POST /api/v1/onboarding/files/{id}/business-check?extractOnly=true`. OCR cục bộ đọc mã số thuế, tên doanh nghiệp và địa chỉ trụ sở. Trong hồ sơ đăng ký lần đầu, người bán xem bản gốc, chỉnh giá trị OCR và bấm **Điền vào hồ sơ**. Khi cập nhật giấy tờ của hồ sơ đã hoàn tất, hệ thống điền các trường còn trống rồi tự gửi bản gốc cho Admin. Hộp thoại đọc giấy tờ tự đóng ngay khi máy chủ nhận thành công. Nếu OCR đọc thiếu, hồ sơ dùng thông tin doanh nghiệp đã khai báo.

Khi thêm chứng nhận, người bán chọn tệp và thấy từng trường được điền trong form chỉ xem. Chứng nhận đủ trường bắt buộc được gửi thẩm định nếu hồ sơ doanh nghiệp đủ điều kiện gửi. Khi chưa hoàn tất đăng ký doanh nghiệp, chứng nhận được lưu vào bản nháp để gửi cùng hồ sơ. Hộp thoại hiển thị kết quả sau khi máy chủ nhận thành công, sau đó tự đóng. Người bán có thể thay tệp nếu OCR đọc thiếu, hoặc gửi lại nếu quá trình lưu gặp lỗi. Admin xác nhận hồ sơ dựa trên bản gốc và checklist thẩm định.

## Đọc tài liệu và API tra cứu tương thích

- Server xác minh owner và đọc bản gốc bằng `scripts/document-ocr.py`. PDF có lớp chữ phù hợp dùng text gốc. Ảnh và trang scan dùng Tesseract `vie+eng` cục bộ. Luồng đọc tối đa 5 trang và giới hạn kích thước ảnh render, thời gian xử lý.
- Khi bật GroqCloud, trường bị thiếu hoặc có dấu hiệu OCR đọc lỗi sẽ kích hoạt lượt đọc bổ sung. API chỉ gửi một ảnh trang giấy chứng nhận bằng JPEG. Với tệp nhiều trang, OCR phải xác định được duy nhất trang giấy chứng nhận trước khi gửi. Với tệp một trang, worker xác nhận số trang trước khi tạo ảnh. Backend kiểm tra kết quả GroqCloud dựa trên các đoạn chữ trích dẫn. Giao diện hiển thị các trường đã đọc. MST xung đột hoặc địa chỉ đổi số nhà sẽ giữ giá trị OCR. Việc đối chiếu vẫn dùng nguồn của Cổng Quốc gia.
- Trích MST từ nội dung giấy tờ, ưu tiên trường có nhãn. Khi `extractOnly=true` và chưa xác định được MST duy nhất, để trống trường này và trả các thông tin còn đọc được. Chế độ chỉ đọc dùng cache `.business-ocr.v1.json`.
- Các mô tả về GroqCloud và tra cứu bên dưới áp dụng cho chế độ tương thích của endpoint khi không gửi `extractOnly=true`. Chế độ đó trả kết quả so sánh và các trạng thái như `AmbiguousTaxId` hoặc `NotRegistrationDocument` cho caller yêu cầu tra cứu.
- Truy cập phiên tìm kiếm công khai tại `https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx`, lấy tham số phiên và gọi chức năng `GetSearch` như giao diện web. Tìm theo MST trước; nếu chưa có bản ghi, thử một lần bằng tên đọc từ giấy tờ. Dù tìm theo tên, chỉ lấy bản ghi có MST trùng chính xác. Không đăng nhập, giải CAPTCHA, dùng proxy hay vượt giới hạn truy cập. Khi trang thay đổi/cần xác thực/lỗi mạng, trả `LookupUnavailable`.
- So sánh MST, tên doanh nghiệp, địa chỉ trụ sở với bản ghi thật. Chuẩn hóa hoa/thường, dấu tiếng Việt, khoảng trắng và dấu câu; không dùng so khớp mờ để gắn nhãn 100%. Trường OCR thiếu không được tính là khớp. Địa chỉ có thay đổi địa giới hoặc viết tắt có thể cần kiểm tra thêm.
- Khi đối chiếu hồ sơ khai báo với giấy tờ, VYGO quy đổi phường Mỹ Xuyên cũ thuộc TP. Long Xuyên về phường Long Xuyên, An Giang. Số nhà và tên đường vẫn phải khớp. [Khoản 80 Điều 1 Nghị quyết 1654/NQ-UBTVQH15](https://angiang.gov.vn/vi/toan-van-nghi-quyet-so-1654nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-tinh-an-giang-nam-2025)
- Chỉ `Matched` với cả 3 trường đầy đủ, khớp mới hiển thị “Khớp 100% các trường đã đối chiếu”, kèm MST, nguồn và thời điểm. Không khẳng định giấy tờ thật, OCR xác thực pháp lý, hay đã được cơ quan nhà nước phê duyệt.
- PDF có lớp chữ lỗi mã font được OCR lại từ ảnh trang. Khi có giấy chứng nhận kèm thư công bố song ngữ, ưu tiên trang giấy chứng nhận; hỗ trợ nhãn ở dòng riêng không có dấu hai chấm. Địa chỉ chỉ loại phần dịch tiếng Anh có dấu phân cách rõ ràng; bỏ tiền tố “Số” trước số nhà khi so sánh, giữ nguyên số nhà/ngõ và địa danh. Khác số nhà vẫn là khác biệt.
- Kết quả lưu cạnh bản gốc private. Chế độ OCR cục bộ dùng `.business-check.v5.json`, chế độ bật GroqCloud dùng `.business-check.v7.ai.json`. Mỗi lần truy cập đều kiểm tra owner trước khi dùng cache. Cache 24 giờ, lỗi OCR hoặc tra cứu tạm thời cache 1 phút. Hai worker tối đa để giới hạn tài nguyên.
- Tự động đối chiếu không thay đổi trust trực tiếp. L1/L2 vẫn theo luồng gửi hồ sơ và chính sách backend hiện tại.

## Cài đặt

Chạy `powershell -File scripts/setup-local-ocr.ps1` để cài thư viện trong `.local/ocr-runtime` và mô hình ngôn ngữ từ repo chính thức Tesseract. Đã cài ở workspace phát triển hiện tại. Python phải có trong PATH của tiến trình API; nếu cần cấu hình `Documents:Ocr:PythonPath` và `Documents:Ocr:ScriptPath` bằng user-secrets hoặc biến môi trường `Documents__Ocr__PythonPath` / `Documents__Ocr__ScriptPath`. Không cần API key OCR.

Thư viện cài cục bộ không đi cùng bản publish. Khi triển khai máy khác cần chuẩn bị Python/runtime/mô hình và chỉ rõ đường dẫn script. Xem giấy phép các phụ thuộc trước khi phân phối runtime.

Để bật lượt đọc bổ sung, đặt `Documents__Ocr__Ai__Enabled=true` trên backend. Lưu khóa GroqCloud trong User Secrets với tên `Documents:Ocr:Ai:ApiKey` hoặc đặt biến môi trường `GROQ_API_KEY`. Model mặc định `qwen/qwen3.8-27b` hỗ trợ ảnh và JSON, có thể đổi qua `Documents__Ocr__Ai__Model`. Tính năng mặc định tắt. Sau khi bật, dùng **Quét lại** trên tài liệu đã lưu để chạy lại ngay.

## Giới hạn nguồn

Đây là bộ kết nối với giao diện tra cứu công khai, không phải API tích hợp được cam kết ổn định. Cần theo dõi thay đổi trang, tần suất và điều kiện sử dụng; khi dùng quy mô lớn nên chuyển sang kênh dữ liệu có thỏa thuận dịch vụ. Không tìm thấy bản ghi không chứng minh doanh nghiệp không tồn tại.

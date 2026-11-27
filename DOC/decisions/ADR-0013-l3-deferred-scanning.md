# Tạm hoãn quét tệp L3

Theo yêu cầu ngày 26/11/2026, tạm tắt quét tệp trong môi trường Development bằng `L3:ScanRequired=false`. Không cần Docker hoặc ClamAV để gửi hồ sơ và xem chứng từ trong chế độ này.

- Backend bỏ qua lời gọi scanner khi tải tệp mới và chấp nhận tệp `Pending` cho gửi hồ sơ, thẩm định và xem tệp. Các tệp cũ không cần tải lại.
- API hiển thị các tệp đó là `Skipped`; giao diện ghi “Chưa quét”, cho xem tệp và ẩn nút quét lại. Không gán kết quả “Đã quét sạch” cho tệp chưa quét.
- Database tiếp tục lưu `Pending`. Khi bật lại `L3:ScanRequired=true`, các tệp này lại phải quét sạch trước khi sử dụng. Tệp đã xác định `Infected` vẫn bị chặn kể cả khi tắt quét.
- Giữ kiểm tra loại/kích thước tệp, hash, quyền truy cập, MFA, L1/L2 và yêu cầu kho production khi cấp L3. Việc tắt quét không mở điều kiện cấp L3 với kho Local.

Mặc định khi không cấu hình `ScanRequired` vẫn là `true`. Khi triển khai môi trường khác và muốn tiếp tục tạm hoãn quét, đặt biến môi trường `L3__ScanRequired=false`. Để triển khai quét sau này, cấu hình `L3:ClamAv:Host` và `L3:ClamAv:Port`, đặt `L3:ScanRequired=true`, khởi động lại backend và quét lại tệp đang chờ.

# Kết quả kiểm tra bước 01

Ngày: 09/11/2026. Môi trường: Windows, Node 22.20.0, .NET SDK 9.0.302, runtime .NET 8, SQL Server LocalDB.

**Cập nhật:** Theo yêu cầu chủ dự án, kết nối chính đã đổi sang SQL Server TCP/database `VYGO`. Kết quả bên dưới ghi nhận đợt khởi tạo trước đó; xem [kết quả SQL Server và LAN mới](STEP-01-SQL-LAN.md) cho cấu hình hiện tại.

## Kết quả đã thực hiện

| Hạng mục | Kết quả |
| --- | --- |
| Restore các project Backend | Đạt |
| Build Backend Debug và Release | Đạt, 0 warning / 0 error |
| TypeScript strict và Vite production build | Đạt |
| Tạo và áp dụng InitialIdentity | Đạt, database mới VYGO_Development |
| EF has-pending-model-changes | Không có thay đổi chưa được migration |
| API system/info | 200, đúng tên VYGO và phiên bản 0.1.0 |
| Liveness với SQL kết nối được | 200 healthy |
| Readiness với SQL kết nối được | 200, sql-server healthy |
| Swagger OpenAPI | 200 |
| Frontend HTML và transform TSX | 200 |
| Vite proxy /api và /health | Đạt, truy cập đúng API và SQL |
| CORS origin được phép | Có Access-Control-Allow-Origin đúng localhost:5173 |
| CORS origin ngoài allowlist | Không trả header cho phép |
| Route không tồn tại | 404 ProblemDetails có traceId |
| SQL cố ý không khả dụng | /health/live vẫn 200; /health/ready trả 503 unhealthy |
| Nội dung health lỗi | Không lộ tên database, connection string hoặc exception |
| Chrome desktop 1440px | Đạt, không tràn ngang |
| Chrome mobile 375px | Đạt, clientWidth và scrollWidth đều 375 |
| Chuyển ngôn ngữ sang Anh và về Việt | Đạt, đổi nội dung và thuộc tính lang |
| Nút kiểm tra lại trong trình duyệt | Đạt, kết thúc ở 3 trạng thái sẵn sàng |

API kiểm thử dùng cổng 15278 vì cổng mặc định 5278 đang có tiến trình khác sử dụng; Vite dùng 5173 với API_PROXY_TARGET tương ứng. Trường hợp SQL lỗi dùng một API riêng ở 15379 và connection string giả không kết nối được. Không dừng tiến trình có sẵn của người dùng.

Ảnh kiểm tra local: `.local/foundation-desktop.png`, `.local/foundation-mobile.png` (ignored).

## Giới hạn của đợt kiểm tra

- Workflow GitHub Actions đã chuẩn bị, chưa chạy trên GitHub.
- Chưa có Auth endpoint hoặc module giao dịch để kiểm thử nghiệp vụ; không coi bước 01 là đã có đăng nhập/phân quyền hoàn chỉnh.
- Chưa triển khai hosting hoặc kiểm thử production. Kết quả ở đây áp dụng cho môi trường local.

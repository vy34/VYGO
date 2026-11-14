# Cập nhật SQL Server và truy cập đa thiết bị

Ngày: 09/11/2026, theo cấu hình và yêu cầu chủ dự án.

## Thay đổi

- Backend đọc `ConnectionStrings:ConnectionString` từ cấu hình hiện có của chủ dự án; bỏ override `Default`/LocalDB ở Development.
- Kết nối SQL Server TCP `127.0.0.1`, database `VYGO`. Không tự chuyển sang `EasyTestConnectionString`.
- Đã kiểm tra database VYGO chưa tồn tại trước khi chạy migration; sau đó tạo VYGO và áp dụng `20261109084729_InitialIdentity` thành công.
- Vite lắng nghe `0.0.0.0:5173`; frontend trên điện thoại dùng same-origin proxy về Backend. Không cần expose API hoặc SQL Server ra LAN.
- Yêu cầu trình duyệt desktop/tablet/mobile đã ghi trong README và ADR-0001 cho các module tiếp theo.

## Kiểm tra

| Hạng mục | Kết quả |
| --- | --- |
| Build Backend | Đạt, 0 warning/error |
| TypeScript + Vite build | Đạt |
| SQL query DB_NAME() | VYGO |
| __EFMigrationsHistory | Có InitialIdentity |
| HTTP qua IP Wi-Fi: trang chủ | 200 |
| HTTP qua IP Wi-Fi: /health/ready | 200 healthy, sql-server healthy |
| HTTP qua IP Wi-Fi: /api/v1/system/info | 200, VYGO 0.1.0 |
| Chrome truy cập bằng IP Wi-Fi, mobile 375px | Đạt, không tràn ngang, 3 trạng thái sẵn sàng |
| Chrome qua LAN: chuyển Việt/Anh và nút thử lại | Đạt |
| Chrome qua LAN: desktop 1440px | Đạt, không tràn ngang |

IP Wi-Fi tại thời điểm kiểm tra: `192.168.1.5`. Địa chỉ có thể đổi khi mạng cấp IP mới. Backend kiểm thử ở cổng mặc định 5278; frontend ở 5173.

Các HTTP và Chrome kiểm tra LAN được chạy từ máy tính đến IP Wi-Fi của máy tính. Đã làm mới phiên Vite để đồng bộ dependency cache sau thay đổi cấu hình. Chưa kiểm tra bằng điện thoại vật lý; truy cập từ thiết bị khác còn phụ thuộc cùng mạng, Wi-Fi isolation và Windows Firewall. Helper mở firewall có phạm vi TCP 5173/LocalSubnet đã được chuẩn bị nhưng chưa chạy; không có thay đổi firewall hoặc network profile trong đợt này.

# Kiểm tra bổ sung khu vực Buyer — 12/11/2026

Phạm vi và phân tích nguồn: [ADR-0007](../decisions/ADR-0007-buyer-workspace.md).

## Kết quả

- `npm run build` tại `VYGO_FE`: PASS TypeScript + production Vite. Còn cảnh báo kích thước bundle trên 500 kB.
- `npm run lint`: không có error; còn các warning React hooks/purity/fast refresh trong dự án.
- `dotnet build VYGO_BE/VYGO_BE.sln --no-restore -c Release`: PASS, 0 warning, 0 error.
- Integration test chọn lọc `OnboardingTests.Buyer_`, `TradeTests.RfqFilters_`, `TradeTests.RfqLifecycle_`: PASS 5/5 trên database test riêng do fixture tạo/xóa; không sửa dữ liệu database VYGO.
- `node scripts/trade-browser-smoke.mjs`: PASS với Chrome headless và API giả lập. Kiểm tra hồ sơ mới và địa chỉ hiển thị, trang Mẫu thử, lọc trạng thái về empty state, RFQ điền sẵn địa chỉ/tiền tệ, gửi lỗi/thử lại, Seller phản hồi, Buyer đóng trao đổi, Member demo, VI/EN và viewport 320/375/1440. Không có JavaScript exception.

Test bộ lọc seed dữ liệu đọc gồm 14 yêu cầu mẫu cùng trạng thái của Buyer, 2 RFQ khác và 1 mẫu của Buyer khác. Xác nhận totalCount/totalPages và hai trang không trùng, phối hợp Kind+Status, Seller xem đúng yêu cầu thuộc mình và bộ lọc lạ trả 400.

Test hồ sơ xác nhận đọc lại thông tin mới từ client khác, không lộ qua tài khoản khác, chặn tiền tệ ngoài danh sách và địa chỉ quá 200 ký tự. Luồng hồ sơ Buyer cũ vẫn hoàn tất được mà không phải cung cấp trường mới.

## Môi trường và giới hạn

Build Debug bị Visual Studio/API đang chạy khóa DLL/PDB; đã kiểm tra bằng Release ở thư mục riêng. Không dừng phiên debug của người dùng. Cần khởi động lại API để code bộ lọc mới có hiệu lực trong phiên chạy local.

Build Vite ban đầu gặp `spawn EPERM` trong sandbox; chạy lại với quyền thực thi đã được duyệt thành công. Không có thay đổi dependency hoặc migration database.

Browser smoke dùng mock, không thay thế việc kiểm tra kết nối UI–API thật sau khi restart backend. Các module Orders/Quotation/Dispute/Notifications/Saved chưa được triển khai trong thay đổi này; thiết kế và dữ liệu cần giữ đã ghi trong ADR-0007.

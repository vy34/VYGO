# ADR-0001 — Nền tảng VYGO

Ngày: 09/11/2026. Phạm vi: bước 01 triển khai local.

Cập nhật cấu trúc backend ngày 19/11/2026: [ADR-0009](ADR-0009-backend-feature-folders.md) gom code vào project API và chia thư mục theo chức năng; xem [hướng dẫn backend hiện tại](../../VYGO_BE/ARCHITECTURE.md).

## Căn cứ

Đặc tả VYGO v1.0 ngày 08/11/2026, đặc biệt §4, §9, §10, §11, §16 và §18. Tài liệu VYBE Trade gốc là nguồn ý tưởng, không thay kiến trúc hiện hành.

## Lựa chọn triển khai bước 01

- Giữ hai thư mục `VYGO_FE`, `VYGO_BE`; không di chuyển solution đang mở bằng Visual Studio.
- Chuyển Frontend từ JSX sang TypeScript strict; tách app/features/shared, từ điển vi/en.
- API tiếp tục target net8.0 của project có sẵn. Dùng EF Core/Identity 8.0.22 tương thích và có sẵn trong môi trường. Chưa nâng framework ở bước nền tảng.
- Backend là modular monolith. Project API giữ tên file `VYGO_BE.csproj`, namespace/assembly là `VYGO.Api`.
- Chuẩn bị Identity với khóa Guid, không tạo tài khoản mặc định hay tự cấp Admin.
- Cập nhật theo chủ dự án ngày 09/11/2026: dùng SQL Server TCP `127.0.0.1`, database `VYGO`, khóa cấu hình `ConnectionStrings:ConnectionString`. Bỏ override LocalDB ở Development; `EasyTestConnectionString` không tự kích hoạt.
- Migrations thực hiện tường minh, không migrate tự động trong startup.
- API version nghiệp vụ `/api/v1`; health endpoint tách `/health/live` và `/health/ready`.
- Vite dev proxy và CORS allowlist; Development local dùng HTTP, môi trường khác bật HTTPS redirect/HSTS.
- Bắt buộc hỗ trợ trình duyệt trên máy tính, tablet và điện thoại. Dev server Vite lắng nghe LAN ở cổng 5173; mobile dùng same-origin proxy đến API trên máy tính. Không đưa địa chỉ localhost của Backend vào browser client khi chạy trên điện thoại.

## Bất biến cần bảo toàn khi xây module sau

- Không có Cart/Checkout. Purchase Request nội địa và RFQ quốc tế hội tụ ở TradeOrder.
- Không tạo đơn chỉ vì seller phản hồi; buyer phải chấp nhận offer/quotation hợp lệ.
- Chấp nhận phải kiểm soát ownership, version, hạn và transaction/idempotency để không sinh đơn trùng.
- Giá, điều kiện và commission rate của đơn phải lưu snapshot.
- Verification L0–L3 có bằng chứng và audit; Admin quyết định, AI chỉ hỗ trợ P1.
- Commission Due chỉ sinh khi Completed hợp lệ; không tự coi giao hàng hay thanh toán bên ngoài là đã đối soát.

## Quyết định nghiệp vụ chưa được chủ dự án xác nhận

Các đề xuất trong §18.2 không được tự chuyển thành chính sách chính thức:

| ID | Nội dung | Đề xuất trong đặc tả |
| --- | --- | --- |
| D-01 | Đăng nhập trước khi gửi PR | Có |
| D-02 | Một tài khoản vừa buyer vừa seller | Có, chặn tự mua |
| D-03 | Số seller mỗi RFQ trong P0 | Một |
| D-04 | Hiệu lực PR/Offer mặc định | Cấu hình, ví dụ 72 giờ |
| D-05 | Giá niêm yết nội địa | Tham khảo, Offer là giá chốt |
| D-06 | Phí giao hàng trong commission base | Không gồm |
| D-07 | Tỷ lệ hoa hồng chính thức | Chưa chốt; 3% chỉ demo |
| D-08 | L3 khi thiếu case thật | Chỉ demo có nhãn rõ |
| D-09 | Auto-complete | Không trong P0 |
| D-10 | Thị trường P0 | VN/EU; Nhật minh họa |
| D-11 | Giấy tờ L1 của nông dân | Chưa xác định tiêu chí |
| D-12 | Thanh toán online | Không trong P0 |
| D-13 | Xử lý dispute | Admin; chưa chốt quy trình/thời hạn |
| D-14 | Số sản phẩm trong PR | Một; RFQ có nhiều item |

Bước 01 không triển khai các chính sách còn mở này. Phạm vi tiếp theo là Auth/RBAC; chính sách giao dịch cần được xác nhận trước module liên quan.

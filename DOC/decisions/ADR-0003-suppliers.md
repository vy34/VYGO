# ADR-0003 — Hồ sơ người bán và danh bạ công khai

> Cập nhật 10/11/2026: [ADR-0004](ADR-0004-onboarding-verification.md) bổ sung cấp L1 tự động theo giấy tờ, Admin xét L2 và phạm vi/thời hạn xác minh. Các giới hạn module verification ở bản ADR ban đầu bên dưới đã được thay thế trong phạm vi này.

Ngày: 09/11/2026. Căn cứ: đặc tả VYGO §3, §7–11 và ảnh trang tìm nhà cung cấp do chủ dự án cung cấp.

## Phạm vi

Trang công khai `/suppliers`, hồ sơ `/suppliers/:id` và màn hình Seller `/seller/profile`. Danh sách dùng dữ liệu API/SQL thực; ảnh tham khảo định hướng bố cục bộ lọc/tìm kiếm/card, không được dùng làm nguồn số liệu hoặc cấp xác minh.

- Mỗi Seller có tối đa một hồ sơ, unique OwnerUserId. Owner lấy từ JWT, không nhận từ body.
- Nông dân/HTX/Doanh nghiệp; tên hiển thị, địa phương, giới thiệu Việt/Anh, nhóm nông sản, thị trường hướng đến và năng lực cung ứng tấn/tháng tùy chọn.
- Draft chỉ owner thấy. Published được tìm kiếm/xem khi chưa đăng nhập. Unpublish ẩn cả URL trực tiếp. Suspended không được owner tự khôi phục.
- L0 mặc định, không có trường chỉnh TrustLevel/VerifiedAt trong request. L1–L3 dành cho module xác minh có thẩm quyền ở giai đoạn sau; không tự cấp theo mô tả hoặc số lượng trường đã nhập.
- Thị trường và sản lượng tự khai, không chứng minh điều kiện xuất khẩu hoặc lượng hàng sẵn có. Không hiển thị nhãn OCR/chứng nhận đã kiểm tra khi chưa có quy trình đó.
- Public DTO không có OwnerUserId, email tài khoản, credentials, rowversion hoặc bằng chứng private.
- Update bắt buộc ExpectedVersion; SQL ROWVERSION và 409 ngăn ghi đè bản mới. Unique owner và foreign keys bảo vệ dữ liệu.

## Tìm kiếm và bộ lọc

Prefix `/api/v1/suppliers`; query `q`, `category` (nhiều), `market` (nhiều), `level` (nhiều), `type` (nhiều), `province`, `sort`, `page`, `pageSize`. Các lựa chọn trong cùng nhóm là OR, giữa các nhóm là AND. Bộ lọc nằm trong URL Frontend; `view=list|grid` chỉ điều khiển giao diện.

SearchText được tạo ở Backend từ tên/địa phương/giới thiệu/nhóm nông sản; bỏ dấu, chuẩn hóa Đ/d và chữ hoa để tìm kiếm không dấu. Sort whitelist trust-desc, name-asc, newest; luôn có khóa phụ Id để phân trang ổn định. Mặc định 6 hồ sơ/trang, API tối đa 24; trả totalCount/totalPages từ query thật.

Facets đếm hồ sơ Published theo từng nhóm trên toàn danh bạ, không phải số sản phẩm và không tự thay đổi theo bộ lọc đang chọn. Migration seed 8 nhóm và 6 thị trường làm taxonomy; không seed doanh nghiệp. EU là nhóm thị trường, không phải khẳng định một điều kiện nhập khẩu chung.

API filters bổ sung `categoryGroups`: nhóm cha `agriculture-food` (Nông sản & Thực phẩm) chứa các mã nhóm con hiện có. Frontend hiển thị cây cha–con, chọn toàn bộ nhóm, dấu chọn một phần và thu gọn/mở rộng. Chọn cha chuyển thành nhiều `category` trong một lần cập nhật URL, giữ các bộ lọc khác và về trang đầu. Nhóm cha đếm mỗi hồ sơ Published một lần, không cộng số đếm các mục con. Chỉ bổ sung metadata trình bày; không đổi mã danh mục, dữ liệu hồ sơ hoặc schema SQL.

Tìm kiếm trong cây hỗ trợ không dấu, khớp tên cha hoặc con và tự mở nhóm chứa kết quả. Khi đang tìm kiếm, chọn cha vẫn chọn toàn bộ mục con của nhóm đó. API phiên bản trước vẫn hiển thị cây từ danh mục phẳng; Frontend không tự suy ra tổng nhóm bằng cách cộng các mục con.

## API

| Method | Endpoint | Quyền |
| --- | --- | --- |
| GET | /api/v1/suppliers | Guest |
| GET | /api/v1/suppliers/filters | Guest |
| GET | /api/v1/suppliers/{id} | Guest, chỉ Published |
| GET | /api/v1/seller/profile | Seller, chỉ hồ sơ thuộc JWT |
| POST | /api/v1/seller/profile | Seller tạo hồ sơ của mình |
| PUT | /api/v1/seller/profile | Seller cập nhật, kèm ExpectedVersion |

Các thao tác Seller được xác thực bằng bearer, không dựa trên refresh cookie. API từ chối Buyer/Guest. Mutation không nhận vai trò, chủ sở hữu hoặc trust từ client.

## Giới hạn và bước sau

Chưa có ảnh upload, chứng nhận đã xác minh hoặc gửi RFQ; card dùng avatar chữ và biểu tượng. Nhóm nông sản hiện phân loại hồ sơ, chưa phải các sản phẩm/SKU. Module verification sẽ bổ sung bằng chứng, lịch sử xét duyệt, hiệu lực/revoke; danh mục sản phẩm sẽ bổ sung listing và dữ liệu tồn/số lượng/giá riêng.

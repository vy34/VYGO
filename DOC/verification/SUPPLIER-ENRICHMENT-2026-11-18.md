# Bổ sung dữ liệu seller và sản phẩm

Đã áp dụng vào database VYGO local ngày 18/11/2026: 4 seller, 32 sản phẩm (Vinamit 10, Nafoods 10, DOVECO 10, Lộc Trời 2).

Dữ liệu tại `VYGO_BE/VYGO_BE/Data/supplier-enrichment.json` có nguồn tham khảo theo doanh nghiệp. Bổ sung các phần còn trống: mô tả tiếng Anh, giới thiệu ngắn, năm thành lập, điện thoại, giờ làm việc khi có nguồn, nhóm khách hàng, quy cách, điểm nổi bật và thông số cơ bản của sản phẩm. Mô tả mặc định do importer tạo được thay bằng nội dung theo từng sản phẩm. Nội dung đã sửa thủ công được giữ lại.

Điều khoản giao nhận, thanh toán, MOQ và mẫu thử chưa công bố được ghi rõ cần liên hệ xác nhận. Không suy diễn giá B2B, tồn kho, công suất từng sản phẩm, chứng nhận hoặc thời hạn bảo hành. Không thay đổi cấp xác minh, tài khoản, ảnh, giấy tờ và trạng thái công khai. Các nội dung khai báo đã có của Lộc Trời được giữ lại. Dữ liệu này bổ sung hồ sơ công khai và catalog; không tạo hồ sơ pháp lý hay quyết định xác minh trong onboarding.

Chạy từ thư mục gốc bằng PowerShell:

```powershell
# Xem số bản ghi sẽ thay đổi; transaction được rollback.
./scripts/Enrich-SupplierCatalog.ps1

# Lưu backup trước khi commit thay đổi.
./scripts/Enrich-SupplierCatalog.ps1 -Apply
```

Script dùng `ConnectionStrings__ConnectionString` nếu có, hoặc `ConnectionStrings:ConnectionString` trong appsettings local. Mỗi seller phải khớp tên và mã số thuế; sản phẩm phải thuộc đúng seller. Thiếu hoặc trùng bản ghi sẽ rollback toàn bộ transaction. Chỉ nên chạy trên database được chọn có chủ đích.

Backup các cột thay đổi nằm trong `.local/supplier-enrichment/before-*.json` (Git bỏ qua). Khóa bản ghi được giữ trong transaction để tránh ghi đè thao tác đồng thời. Lần chạy lại sau khi áp dụng trả về 0 seller và 0 sản phẩm cần thay đổi.

Kiểm tra trực tiếp SQL: 32/32 sản phẩm có mô tả Anh, điểm nổi bật, thông số có tên tiếng Việt, hướng dẫn thanh toán; JSON dùng đúng PascalCase mà `CatalogService` đọc. API localhost:5278 không chạy tại thời điểm kiểm tra, nên chưa kiểm tra giao diện qua API.

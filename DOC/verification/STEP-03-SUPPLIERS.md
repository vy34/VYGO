# Kiểm tra hồ sơ và danh bạ nhà cung cấp

Ngày: 09/11/2026. Môi trường: Windows, SDK .NET 9.0.302 / target net8.0, SQL Server TCP, Node 22.20.0, Chrome headless.

## Backend và database

- Release build và 38 integration tests: đạt, không skip. Gồm 25 test Auth và 13 test hồ sơ/danh bạ.
- Migration `20261109102259_AddSellerProfiles` đã áp dụng vào VYGO. Tạo SellerProfiles, SupplierCategories, SupplierMarkets và hai bảng liên kết. Chỉ seed taxonomy, không seed doanh nghiệp.
- EF báo không có model change chưa được migration.
- Tests chạy trên database GUID riêng và tự xóa, không sử dụng dữ liệu nghiệp vụ VYGO.

Các trường hợp mới: Guest/Buyer không tạo được hồ sơ; owner từ JWT và L0 không thể bị ghi đè bằng request; public không lộ credential/owner; draft/publish/unpublish; tìm kiếm không dấu; bộ lọc category/market/trust/type kết hợp; rowversion cũ 409; một hồ sơ mỗi Seller và cách ly owner; query/capacity/category không hợp lệ; facets chỉ đếm Published; phân trang và sort trust ổn định.

## Frontend

TypeScript strict + Vite production build: đạt.

Chrome kiểm tra trên các chiều rộng 320, 375, 768, 1024, 1280 và 1440px, Việt/Anh, không tràn ngang. Kiểm thử qua API thật với 8 hồ sơ ghi rõ DEMO trong database `VYGO_SuppliersUiTests_<guid>` riêng.

| Luồng | Kết quả |
| --- | --- |
| Danh bạ chưa có hồ sơ | Trạng thái rỗng và CTA đăng ký Seller |
| Tìm kiếm không dấu/tên nhóm | Đúng số kết quả, URL giữ qua reload |
| Category + market kết hợp | Đúng dữ liệu từ server |
| Sort newest và trang 2 | Đúng thứ tự, tổng số và nút cuối trang |
| Chuyển danh sách/lưới | Giữ query và trang |
| Xem hồ sơ public | Đủ nhóm sản phẩm, thị trường, năng lực và L0/self-declared |
| Filter mobile dialog | Mở, chọn, xem kết quả; Escape đóng |
| Không có kết quả/URL bộ lọc sai/trang quá cuối | Có hành động phục hồi phù hợp |
| API bị ngắt rồi thử lại | Hiện lỗi, giữ tìm kiếm, retry thành công |
| Seller chưa đăng nhập mở editor | Chuyển đăng nhập |
| Tạo/lưu nháp rồi reload | Giữ dữ liệu, không hiện công khai |
| Công khai rồi tìm kiếm | Tìm được hồ sơ đã lưu |
| Tắt công khai | URL công khai cũng không xem được |
| Footer về mục tổng quan | Đúng route/hash/vị trí sau khi React render |
| JavaScript | Không có uncaught exception |

Server QA chạy ở 15173/15278 với Vite cache riêng; giữ nguyên Frontend 5173 đang có và không khởi động vào cổng Backend 5278 của người dùng. Database và tiến trình QA được dọn sau kiểm thử.

Ảnh local (ignored): `.local/suppliers-desktop.png`, `.local/suppliers-mobile-top.png`, `.local/supplier-profile-mobile.png`, `.local/seller-profile-editor-mobile.png`. Ảnh có mẫu DEMO thuộc QA, không phải doanh nghiệp thật hoặc dữ liệu seed vào VYGO.

Chưa kiểm tra điện thoại vật lý hoặc deployment hosting. Các nút gửi RFQ/chứng nhận OCR trong ảnh tham khảo chưa được đưa vào vì những module đó chưa triển khai.

## Cập nhật danh mục cha–con

- Danh mục công khai đổi sang nhóm cha “Nông sản & Thực phẩm” và tám mục con hiện có. Chọn cả nhóm/chọn một phần/bỏ chọn cả nhóm, mở/thu gọn và tìm không dấu hoạt động trên desktop và hộp thoại điện thoại. Việt/Anh có tên nhóm và nhãn thao tác tương ứng.
- Backend trả metadata nhóm cha và số nhà cung cấp Published không trùng. Test mới tạo hồ sơ nháp có ba nhóm con, công khai rồi ẩn lại: tổng nhóm cha chỉ tăng một và trở về ban đầu; chọn toàn bộ mục con trả hồ sơ một lần.
- `dotnet test VYGO_BE/VYGO_BE.sln --configuration Release --no-restore`: 39/39 đạt trên SQL test riêng, không ghi vào database chính VYGO.
- `npm run build`: đạt. Chrome headless với API fixture: chọn cha cập nhật đủ tám mã, đặt lại phân trang và giữ market/sort/view; trạng thái một phần đồng bộ với shortcut và hộp thoại; tìm tên cha/con; Space chọn checkbox; không tràn ngang tại 1440/1024/768/375/320 px; API cũ vẫn hiển thị cây và không bịa tổng; không có JavaScript exception.
- Script local: `.local/category-tree-smoke.mjs`. Ảnh local: `.local/category-tree-desktop.png`, `.local/category-tree-mobile.png`. Số đếm trong ảnh là fixture QA, không phải dữ liệu chính.
- Không có migration mới. Backend đang chạy phiên bản cũ cần nạp lại bản build để trả trường `categoryGroups` và số đếm nhóm cha; giao diện có fallback trong lúc đó.

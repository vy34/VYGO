# Giá tham khảo và ảnh catalog — 18/11/2026

Đã cập nhật database VYGO local: 32 sản phẩm có giá tham khảo VND và ảnh; thêm 30 ảnh từ website doanh nghiệp, giữ 2 ảnh đã có của Lộc Trời.

Nguồn, đơn vị, giá và phân loại `listed`/`estimated` được lưu trong `VYGO_BE/VYGO_BE/Data/supplier-pricing-media.json`. Mỗi sản phẩm có thông số song ngữ giải thích cơ sở giá và ngày tham khảo. Đây là giá tham khảo; không phải cam kết chào bán B2B.

- Vinamit: 10 giá bán lẻ tham khảo từ website chính thức, theo từng gói/lon/trái.
- DOVECO: ngô ngọt Tetra Recart 18.000 đồng/hộp, nước dứa Tetra Prisma 15.000 đồng/hộp và dưa chuột dầm giấm 28.000 đồng/hộp theo giá công khai. Các sản phẩm còn lại dùng giá ước tính.
- Nafoods: 10 giá IQF ước tính theo kg vì doanh nghiệp yêu cầu liên hệ báo giá.
- Lộc Trời: gạo ST25 hữu cơ 47.000 đồng/kg (quy đổi tham khảo 235.000 đồng/túi 5 kg); hồ tiêu đen 180.000 đồng/kg. Cả hai là ước tính theo sản phẩm tương đương, không phải báo giá của Lộc Trời.

Ảnh lấy từ trang sản phẩm hoặc thẻ sản phẩm trong danh mục chính thức. Ảnh được tải về, giải mã và chuẩn hóa JPEG bằng cùng bộ xử lý của ứng dụng; không phụ thuộc hotlink từ website ngoài khi người dùng mở catalog. Manifest local lưu URL nguồn, tên trang và SHA-256 ảnh sau xử lý.

```powershell
# Chuẩn bị ảnh và manifest local (cần mạng, requests, beautifulsoup4 và Pillow).
python scripts/collect-catalog-price-media.py

# Chỉ kiểm tra, không sửa database hoặc kho ảnh.
./scripts/Import-SupplierPricesAndImages.ps1

# Ghi database và kho ảnh trong transaction, lưu backup trước commit.
./scripts/Import-SupplierPricesAndImages.ps1 -Apply
```

Script khớp tên sản phẩm, seller và mã số thuế; xác nhận đơn vị trước khi áp dụng. Giữ ảnh có sẵn, kiểm tra SHA-256 ảnh mới, rollback nếu không đầy đủ. Chạy lại sau khi import trả về 0 thay đổi và 0 ảnh mới. Backup nằm trong `.local/catalog-price-media/before-*.json`; ảnh mới trong `VYGO_BE/VYGO_BE/private-documents/catalog-media` với cấu hình storage mặc định.

Chuẩn hóa đơn vị catalog: `boxes` (hộp), `packs` (gói), `cans` (lon), `fruits` (trái), `kg`. Frontend và validation API cùng hỗ trợ các mã này. Thẻ sản phẩm trong gian hàng cũng hiện nhãn “Giá tham khảo”. Ảnh dùng `object-fit: contain` để hiển thị trọn bao bì trong khung.

Kiểm tra SQL/file: 32/32 giá dương và 32/32 ảnh JPEG tồn tại. Kiểm tra trực quan contact sheet của 30 ảnh nguồn trước khi import. Frontend production build thành công. Backend build vào thư mục riêng thành công, 0 warning/error, do phiên IDE giữ khóa DLL mặc định.

API kiểm tra riêng ở cổng 15278: cả 32 sản phẩm trả giá VND dương, mã đơn vị được hỗ trợ, thông số cơ sở giá và endpoint ảnh HTTP 200 `image/jpeg`. Chrome ẩn kiểm tra tab Nông sản DOVECO: 3 ảnh tải thành công, có nhãn giá tham khảo, không còn đơn vị “Chưa khai báo”. Desktop 1704px và mobile 375px đều đạt, mobile không tràn ngang. Screenshot trong `.local/catalog-price-media/doveco-desktop.png` và `doveco-mobile.png`.

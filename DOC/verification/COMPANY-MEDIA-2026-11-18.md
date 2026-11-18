# Logo và ảnh bìa công ty — 18/11/2026

Đã bổ sung trực tiếp database VYGO local: 3 logo và 3 ảnh bìa cho Vinamit, Nafoods Group và DOVECO. Giữ nguyên logo, ảnh bìa và thư viện ảnh đã có của Lộc Trời. Cả 4 công ty hiện có logo và ảnh bìa.

Nguồn chính thức được lưu trong `VYGO_BE/VYGO_BE/Data/company-media.json`: trang giới thiệu Vinamit, câu chuyện Nafoods và bài giới thiệu DOVECO. Logo lấy từ header website chính thức. Ảnh bìa lần lượt là ảnh cơ sở Vinamit, nhà máy Nafoods Tây Nguyên và nhà máy DOVECO Sơn La.

```powershell
python scripts/prepare-company-media.py
./scripts/Import-CompanyMedia.ps1
./scripts/Import-CompanyMedia.ps1 -Apply
```

Script chuẩn bị tải nguồn công khai, chuyển SVG logo sang raster bằng Chrome ẩn khi cần, căn logo trên nền trắng vuông và tạo JPEG data URL đúng giới hạn 500.000 ký tự. Các ảnh được lưu trực tiếp trong `AvatarDataUrl` và `StorefrontJson.CoverDataUrl`, nên giao diện không tải ảnh từ website bên ngoài.

Importer khớp tên công ty và mã số thuế, kiểm tra SHA-256, chỉ điền trường ảnh còn trống và giữ các nội dung khác. Toàn bộ cập nhật nằm trong transaction; backup tại `.local/company-media/before-*.json`. Chạy lại sau khi import trả về 0 thay đổi.

Kiểm chứng qua API đang chạy ở cổng 5278: cả 4 công ty có avatar và cover data URL JPEG trong giới hạn. Chrome ẩn trên frontend đang chạy ở cổng 5174: 4 logo trong danh sách và logo/ảnh bìa của cả 4 hồ sơ tải thành công. DOVECO ở mobile 375px không tràn ngang. Screenshot nằm tại `.local/company-media/company-<taxId>.png` và `doveco-mobile.png`.

Không sửa frontend/backend trong bước này; dùng khả năng hiển thị ảnh đã có.

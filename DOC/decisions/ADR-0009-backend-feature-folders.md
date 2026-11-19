# ADR-0009 — Gom backend vào một project, chia theo chức năng

Ngày: 19/11/2026. Theo yêu cầu chủ dự án.

## Quyết định

Gom code sản xuất của `VYGO.Application`, `VYGO.Domain`, `VYGO.Infrastructure` vào project API hiện có `VYGO_BE/VYGO_BE/VYGO_BE.csproj`. Giữ tên assembly `VYGO.Api`, tên/đường dẫn solution và launch profile Visual Studio.

Trong project API, mỗi chức năng ở `Features/<Tên>/` có các thư mục `Controllers`, `Contracts`, `Models`, `Services`, `Persistence` khi cần. Phần chung ở `Shared`, gồm đăng ký DI, DbContext và toàn bộ lịch sử migration. Namespace đi theo thư mục mới.

`VYGO.Tests` là project kiểm thử riêng; các file test cũng được chia theo chức năng. Solution còn hai project: ứng dụng và kiểm thử.

## Lý do và tác động

Người bảo trì có thể tìm toàn bộ code của một nghiệp vụ trong một nhánh thư mục ở Solution Explorer. Ranh giới nghiệp vụ được thể hiện qua thư mục và namespace; không còn ràng buộc phụ thuộc giữa ba assembly Application/Domain/Infrastructure. Controller tiếp tục gọi service, contract/model vẫn có trách nhiệm riêng.

Tất cả migration chuyển cùng DbContext sang assembly API. Cập nhật lệnh `dotnet ef` để cả `--project` và `--startup-project` trỏ tới `VYGO_BE/VYGO_BE`. Khi tạo migration mới, dùng `--output-dir Shared/Persistence/Migrations`.

Giữ nguyên migration ID, tên bảng/cột và các thao tác migration. SQL sinh từ toàn bộ lịch sử migration trước/sau chuyển phải giống nhau; EF không được báo thay đổi model chưa có migration. Không cần chạy cập nhật database chỉ vì thay đổi cấu trúc này.

Xem [bản đồ backend và hướng dẫn tìm code](../../VYGO_BE/ARCHITECTURE.md).

# Kiểm chứng sắp xếp backend — 19/11/2026

Thực hiện theo [ADR-0009](../decisions/ADR-0009-backend-feature-folders.md). Hướng dẫn tìm code: [backend architecture](../../VYGO_BE/ARCHITECTURE.md).

## Kết quả

- Chuyển 248 file C# sang thư mục theo chức năng, gồm code ứng dụng và test. `Program.cs` cập nhật namespace và gọi `AddBackendServices`.
- Gộp package runtime vào project `VYGO_BE/VYGO_BE/VYGO_BE.csproj`, bỏ ba project cũ khỏi solution. Giữ project kiểm thử riêng.
- Namespace ứng dụng đi theo `VYGO.Api.Features.*` và `VYGO.Api.Shared.*`; cập nhật tương ứng trong test, migration và snapshot.
- Giữ nguyên đường dẫn cấu hình, user secrets ID, assembly `VYGO.Api`, launch profile, dữ liệu import và file tài liệu local.

## Các bước đã chạy

| Kiểm tra | Kết quả |
| --- | --- |
| Build trước khi gom code | 0 lỗi, 0 cảnh báo |
| Toàn bộ test trước khi gom code | 446 qua, 1 lỗi, 0 bỏ qua, tổng 447 |
| Build API và test sau khi gom code | 0 lỗi, 0 cảnh báo |
| Build toàn solution cấu hình Release sau khi gom code | 0 lỗi, 0 cảnh báo |
| Toàn bộ test sau khi gom code | 446 qua, 1 lỗi, 0 bỏ qua, tổng 447 |
| SQL sinh từ toàn bộ lịch sử migration trước/sau | Giống nhau từng byte |
| `dotnet ef migrations has-pending-model-changes` | Không có thay đổi model chưa được migration |

Build/test dùng cấu hình `Reorganization` để không ghi đè file Debug của phiên Visual Studio. Build solution cũng được kiểm tra bằng cấu hình Release. Các test database chạy trên database test do fixture tạo, không chạy cập nhật schema cho database ứng dụng.

SHA-256 của SQL migration cả trước và sau:

```text
76BA1E5571F99443EC050EBF209B63E33E6DCAE9553371059F5837DDB0B8A1DF
```

## Lỗi có sẵn được xác nhận trước khi thay đổi

`RfqNumberMigrationTests.UpgradeNumbersLegacyDocumentsInCreationOrderPerBuyer_PreservingIdsAndState` quay schema về `20261113105442_LinkRfqNotifications`, sau đó dùng model `ApplicationUser` hiện tại để ghi dữ liệu. Model này có các cột `PasswordResetCodeAttempts`, `PasswordResetCodeExpiresAt`, `PasswordResetCodeHash`, trong khi schema cũ chưa có. SQL Server trả lỗi `Invalid column name` trước khi test đi đến bước kiểm tra nâng cấp số RFQ.

Test này lỗi giống nhau trước và sau khi sắp xếp. Thay đổi cấu trúc không chỉnh logic test hoặc lịch sử migration để che lỗi. File hiện tại: `VYGO_BE/VYGO.Tests/Features/Trade/RfqNumberMigrationTests.cs`.

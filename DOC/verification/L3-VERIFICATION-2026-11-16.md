# Seller L3 và Admin — triển khai ngày 16/11/2026

Đọc cùng [ADR-0008](../decisions/ADR-0008-l3-verification.md) và [kế hoạch trước code](../VYGO-L3-KE-HOACH-TRIEN-KHAI.txt).

## Đường vào

- Seller: `/seller/verification` → tab **L3 · VN–EU**.
- Admin: `/admin/verification` → tab **L3 · VN–EU**.
- Buyer/Guest tiếp tục xem cấp, phạm vi và thời hạn tại hồ sơ supplier công khai; không có quyền xem hồ sơ L3 private.
- L1/L2 có tab riêng, không đổi cơ chế xét duyệt cũ.

## Đã có

1. Seller tạo/lưu nháp; giao dịch, đối tác EU, người tham chiếu, Bill of Lading/C/O, xác nhận quyền cung cấp dữ liệu.
2. Upload PDF/PNG/JPEG tối đa 15 MB; 30 tệp/case, 300 tệp/tài khoản; scan pending/infected không được preview/dùng xét duyệt. Có retry scan pending. Upload/rescan giới hạn 10 yêu cầu/phút/IP; API L3 thông thường 100/phút/IP.
3. Submit yêu cầu L1/L2 đúng chủ thể còn hiệu lực, hai chứng từ sạch khác nội dung, ngày giao dịch trong policy. Chốt hash snapshot, policy và ID căn cứ. Không tự nâng trust.
4. Reviewer có quyền riêng và MFA nhận case; kiểm tra nguồn liên hệ độc lập, người xác nhận, phương thức/ngày, kết quả, phạm vi và proof. Không tự động gọi URL hoặc gửi email.
5. Approver khác reviewer và owner; MFA gần đây; kiểm tra lại tất cả điều kiện, hash và policy; hạn L3 bị chặn theo thời hạn L1/L2 và policy.
6. RequestChanges/Reject có lý do. Seller tạo bản bổ sung/gia hạn; bản cũ và lịch sử giữ nguyên. Withdrawal trước review, không xóa dữ liệu đã nộp.
7. Cấp/thu hồi có decision, projection profile và audit; retry/idempotency không sinh trùng. Gia hạn thay grant cũ. Đường API quyết định cũ không được xử lý L3.
8. Owner không đọc review nội bộ/proof tham chiếu; Admin tổng quát chưa được cấp quyền không đọc được bằng chứng L3. Download ghi file ID/actor/thời điểm/trace, kiểm tra hash trước trả dữ liệu.
9. L1/L2 bị thu hồi qua API thì grant phụ thuộc được thu hồi ngay. Public supplier/catalog/matching gọi đường kiểm hết hiệu lực hiện có; L3 không còn hợp lệ bị loại khỏi projection. Có worker hết hạn opt-in.
10. MFA có setup, xác nhận khóa, step-up, recovery codes một lần, tạo lại codes và thay/khôi phục authenticator. Dữ liệu nhập nhạy cảm ở bộ nhớ UI, không lưu localStorage. Đổi account remount component để không giữ thông tin của tài khoản trước.

## Migration và chạy local

Migration mới: `20261116061339_AddL3Verification`. Chỉ bổ sung cấu trúc L3; không seed/nâng trust doanh nghiệp cũ. Bao gồm temporal tables và trigger append-only cho L3Events.

Đã xác nhận EF trỏ tới database **VYGO**, data source **tcp:127.0.0.1**, rồi áp dụng migration local thành công trong lượt triển khai này. Chưa cấu hình credential cloud, chưa tự cấp permission cho tài khoản Admin nào, chưa bật chính sách hoặc worker. Backend đang debug cần được khởi động lại để nạp code mới.

Build cấu hình `L3` để tránh khóa file của API đang debug:

```powershell
dotnet restore VYGO_BE/VYGO.Tests/VYGO.Tests.csproj
dotnet build VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-restore -c L3 -m:1 -p:UseSharedCompilation=false
dotnet ef database update --project VYGO_BE/VYGO.Infrastructure --startup-project VYGO_BE/VYGO_BE --configuration L3 --no-build
```

Sau migration, khởi động lại backend đang debug rồi refresh frontend. Không tự thay phiên debug của người dùng.

## Cấp quyền cho hai Admin có thật

Không chọn/tạo tài khoản thương mại mẫu hoặc cấp quyền hàng loạt. Người vận hành chỉ định tài khoản Admin hiện có; hai người khác nhau thực hiện review và approve.

```powershell
dotnet run --no-build --configuration L3 --project VYGO_BE/VYGO_BE -- --grant-l3-permission --L3Provision:Email=reviewer@example.com --L3Provision:Permission=l3.review
dotnet run --no-build --configuration L3 --project VYGO_BE/VYGO_BE -- --grant-l3-permission --L3Provision:Email=approver@example.com --L3Provision:Permission=l3.approve
```

Thay email mẫu bằng tài khoản thật. Command chỉ gán claim cho Admin đã tồn tại, không nâng tài khoản Seller/Buyer thành Admin, không mở server. Có thể thu hồi claim bằng cùng command và `--L3Provision:Revoke=true`. Permission được service đọc lại từ DB, không đợi JWT cũ hết hạn.

Mỗi Admin mở tab L3, nhập mật khẩu → thiết lập authenticator → nhập mã 6 số để bật → lưu recovery codes an toàn. Mỗi session phải step-up riêng; hiệu lực 10 phút. Code authenticator vừa dùng không được dùng lại trong 2 phút; chờ code mới hoặc dùng recovery code khác. Không đưa khóa/recovery codes vào ảnh chụp, ticket hoặc log.

## Cấu hình để tiếp nhận và cấp L3 thật

Mẫu nằm trong `appsettings.example.json`; credentials dùng secret/environment, không commit.

| Cấu hình | Ý nghĩa |
| --- | --- |
| `L3__Enabled` | Mặc định true cho truy cập workflow; false chặn mutation |
| `L3__PolicyApproved` | Mặc định false; chỉ true sau khi chính sách đã được chốt để nhận hồ sơ |
| `L3__PolicyVersion` | Ví dụ `vygo-l3-v1`; đổi version khi thay chính sách, tối đa 30 ký tự |
| `L3__TradeAgeMonths` | Đề xuất 24; tuổi giao dịch tối đa |
| `L3__ReferenceAgeDays` | Đề xuất 90; độ mới kết quả tham chiếu |
| `L3__GrantMonths` | Đề xuất 12; giới hạn L3, đồng thời bị chặn bởi căn cứ L1/L2 |
| `L3__StorageProvider` | `Local` cho dev; `AzureBlob` cho kho production đã chuẩn bị |
| `L3__Azure__ContainerUrl` | HTTPS URL container private: `https://ACCOUNT.blob.core.windows.net/CONTAINER`, không query/fragment |
| `L3__Azure__SasToken` | SAS backend tối thiểu quyền đọc/tạo/ghi cần thiết; không public, không gửi cho trình duyệt |
| `L3__ClamAv__Host`, `L3__ClamAv__Port` | ClamAV INSTREAM trong mạng tin cậy, port mặc định 3310 |
| `L3__ExpiryWorkerEnabled` | Bật sau migration; kiểm hết hạn mỗi 10 phút |
| `L3__StoragePath` | Tùy chọn đường private local chỉ phục vụ phát triển |

Container phải được tạo sẵn, giữ private, bật versioning/retention/backup theo chính sách vận hành. SDK không tự tạo container hoặc mở quyền public. Adapter kiểm chế độ private khi đọc/ghi, điều kiện chống ghi đè khi upload, mã hóa server khi đọc và hash trong service. Không trộn file L3 với ảnh catalog. Không đổi provider khi đã có evidence mà chưa chuyển đúng nội dung/hash sang kho mới.

Local adapter luôn báo chưa sẵn sàng cấp thật; không có flag cấu hình để giả local thành production. Có thể lưu nháp trên local. Muốn submit cần policy đã bật và tệp quét sạch; muốn approve cần cả kho production, scanner và policy. Tệp pending có thể quét lại khi scanner sẵn sàng; sau khi đổi kho cần nộp lại/chuyển tệp có kiểm chứng, không giả đánh dấu sạch.

Không log SAS/token, response body Azure/ClamAV, giấy tờ hoặc dữ liệu liên hệ. Azure SDK request/content logging bị tắt. Cần cấp runtime DB account tối thiểu, không DDL/tắt trigger; tài khoản migration riêng. Temporal/trigger không bảo vệ tuyệt đối trước DB owner đặc quyền.

SDK Azure Storage Blobs `12.25.1`. Căn cứ giao thức: [Put Blob](https://learn.microsoft.com/en-us/rest/api/storageservices/put-blob), [Get Blob](https://learn.microsoft.com/en-us/rest/api/storageservices/get-blob). Không tự viết thuật toán ký request; dùng SDK chính thức.

## Kiểm chứng

- Backend toàn bộ đã đạt 441/441, không skip; báo cáo `VYGO_BE/VYGO.Tests/TestResults/l3-full.trx`.
- Bộ L3 bao gồm workflow, owner/private proof, quyền riêng/MFA, chống bypass API cũ, quarantine/hash, version/revision, căn cứ hết hiệu lực, recovery codes/rotation, hai người duyệt, storage gate, approve đồng thời và request key khác payload.
- Sau kiểm tra toàn suite, bổ sung recheck quyền/trạng thái sau scan I/O để ngăn upload/rescan chạy muộn sửa case đã nộp; chạy lại **8/8 test L3 đạt**. Model không thay đổi sau migration.
- Frontend TypeScript/production build đã đạt; còn cảnh báo bundle lớn hiện có. Lint exit 0; không có warning ở file L3 trong lượt kiểm tra đã thực hiện.
- `node scripts/l3-browser-smoke.mjs`: đã đạt Seller draft/submit → Reviewer → Approver, lỗi/thử lại giữ request key, owner không thấy review nội bộ, VI/EN ở 1440/390/320px. Ảnh `.local/l3-{vi,en}-{1440,390,320}.png`.
- Browser smoke dùng API giả lập. Backend integration dùng SQL Server test riêng và storage/scanner giả lập; không gọi Azure/ClamAV thật, không seed doanh nghiệp thật hoặc xác nhận đối tác giả thành L3 thật.
- Sửa test isolation có sẵn ở `SalesColumnFilterTests`: số đơn lặp theo Seller và tên đối tác dùng chung làm test toàn suite trả hai dòng. Test nay dùng tên đối tác duy nhất trong dữ liệu của chính nó; không đổi logic lọc đơn sản phẩm.

## Phần chưa nghiệm thu vận hành

- Chưa xác minh chứng từ XNK/đối tác EU thật và chưa cấp L3 thật.
- Chưa provisioning Azure, cấp SAS, triển khai scanner hoặc kiểm tra mạng/TLS/backup tại hosting.
- Chưa diễn tập restore SQL + file/audit và quyền runtime DB production.
- Chưa có browser E2E dùng API thật; Chrome smoke và SQL/API integration là hai lớp riêng.
- Chưa có nhắc trước hạn, retention/cleanup tự động hoặc màn demo độc lập. Hiện worker chỉ xử lý hết hiệu lực; trường hợp hạ tầng lỗi có log loại lỗi và đường đọc vẫn kiểm hạn.
- Upload có thể để lại object mồ côi nếu ghi object thành công nhưng DB/state check thất bại. Object không có metadata DB không thể tải qua API; cần xử lý đối soát/retention riêng trước vận hành dài hạn, không tự xóa file đã làm bằng chứng.
- Chưa phân tích chuyên biệt cấu trúc PDF mã hóa; magic bytes và antivirus không chứng minh tài liệu thật/đọc được. Admin phải yêu cầu bổ sung nếu không kiểm tra được.

Chỉ đánh dấu nghiệm thu cấp L3 production khi các điều kiện vận hành và case thật được hoàn thành, không dựa riêng vào build hoặc test dùng mock.

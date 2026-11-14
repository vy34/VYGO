# Luồng xác minh chứng chỉ

Ngày cập nhật: 10/11/2026.

Tải file → OCR gợi ý thông tin → Admin đối chiếu nguồn chính thức → kiểm tra doanh nghiệp/cơ sở, đơn vị cấp, số chứng chỉ, phạm vi và hiệu lực → lưu bằng chứng và thời điểm kiểm tra → Admin quyết định L2.

## Phạm vi đang triển khai

- OCR tự chạy sau khi người bán tải file; dùng lại bộ đọc PDF/ảnh hiện có. Có thể điền gợi ý vào form theo thao tác của người dùng. OCR không tạo trạng thái đã xác minh. OCR lỗi vẫn cho Admin xem bản gốc để đối chiếu thủ công.
- Tra cứu nguồn được thực hiện thủ công bởi Admin qua đường dẫn nguồn chính thức. Chưa có kết nối API registry tự động, chưa cấu hình tài khoản hay thuê bao của các nguồn. Không lấy nội dung từ URL do người dùng nhập trên server.
- Nguồn gợi ý: GLOBALG.A.P. Supply Chain Portal, IAF CertSearch cho ISO, USDA Organic Integrity Database, EU TRACES và BRCGS Directory. FDA là đăng ký cơ sở, không đủ điều kiện làm chứng nhận cấp L2.
- Mỗi kết quả đối chiếu lưu trong lịch sử chỉ thêm của case đã nộp: người kiểm tra, giờ server, phương thức `ManualOfficialSource`, dữ liệu bản ghi nguồn, URL, ghi chú, các mục đã kiểm tra, file bằng chứng nguồn và SHA-256 của file gốc/bằng chứng. Chỉ Admin được đọc chi tiết nội bộ. Người bán thấy trạng thái và thời điểm kiểm tra.
- Admin phải tải PDF/PNG/JPG của bản ghi/ảnh chụp/xác nhận nguồn. Bằng chứng thuộc người kiểm tra và phải khác nội dung file người bán nộp. Hash chỉ chứng minh nội dung file đã lưu; Admin vẫn phải đánh giá nội dung và nguồn.
- Các kết quả gồm `Verified`, `Mismatch`, `NotFound`, `LookupUnavailable`. Hai kết quả cuối không phải kết luận giả mạo. Nguồn có thể yêu cầu đăng nhập; Admin thực hiện theo quyền truy cập của mình.

## Điều kiện cấp L2

Backend bắt buộc tất cả chứng chỉ trong snapshot có kết quả mới nhất là `Verified`, nguồn ghi `Active`, đúng số chứng chỉ, đủ dữ liệu doanh nghiệp/cơ sở, địa chỉ, đơn vị cấp, phạm vi và ba mục kiểm tra. Admin ghi rõ mối quan hệ cơ sở với người bán, nhất là khi tên cơ sở khác pháp nhân.

Mỗi kiểm tra phải được ghi trong 30 ngày gần nhất, gắn đúng ID/hash file gốc và có bằng chứng nguồn nguyên vẹn. Mốc 30 ngày là chính sách VYGO cho độ mới của kết quả kiểm tra. L2 vẫn cần L1, tài khoản không bị đình chỉ, không tự duyệt và đúng phiên bản case. Việc chỉ gửi các checkbox của quyết định L2 không vượt qua điều kiện này.

Ngày hiệu lực L2 lấy theo ngày sớm nhất trong nguồn đã đối chiếu. Chứng chỉ không có ngày hết hạn được khai báo rõ ở cả form người bán và kết quả nguồn; không tạo ngày hết hạn giả. Với nguồn không có ngày hết hạn, VYGO đặt hạn kiểm tra lại sau 30 ngày, dùng hạn đó để tính hiệu lực L2. Hồ sơ cần nộp lại để duyệt khi hết hiệu lực. Cơ chế hết hạn hiện có tính lại cấp về bằng chứng còn hiệu lực.

Khi chỉnh sửa thông tin/file, phải gửi snapshot mới; kết quả cũ không chuyển sang snapshot mới. Thao tác ghi kết quả kiểm tra thay đổi row version của case. Ghi đè bằng phiên bản cũ bị trả `409`.

## Nguồn đơn vị cấp riêng

Các registry có tên miền chính thức được xác định trong `CertificateVerificationPolicy`. Với VietGAP/HACCP/Halal/chứng chỉ khác, hoặc tra trực tiếp tổ chức cấp thay cho registry, cấu hình chính xác hostname đã được người vận hành kiểm tra:

```json
{
  "Documents": {
    "Certificates": {
      "IssuerHosts": ["verified-issuer-host.example"]
    }
  }
}
```

Đây là ví dụ cấu hình, không phải nguồn thật. Mặc định danh sách rỗng. Danh sách áp dụng cho nguồn đơn vị cấp ở mọi loại chứng chỉ; chỉ thêm hostname của tổ chức cấp đã được kiểm tra thẩm quyền. URL phải dùng HTTPS, không có userinfo, fragment hay cổng tùy chọn. Không dùng wildcard hoặc suy luận nguồn chính thức từ tên miền người bán nhập.

## API và migration

- `POST /api/v1/onboarding/files/{id}/certificate-ocr`: Seller đọc file của mình; Admin đọc bản gốc để thẩm định.
- `GET /api/v1/onboarding/certificate-sources?name=...`: nguồn gợi ý.
- `POST /api/v1/onboarding/admin/verification/{id}/certificates`: lưu một kết quả đối chiếu cùng bằng chứng, `expectedVersion` và `certificateId`.
- `POST /api/v1/onboarding/files`: cho phép Admin tải bằng chứng nguồn thuộc tài khoản của mình.
- Migration `AddCertificateReviewEvidence` thêm cột JSON lịch sử vào `VerificationCases`, mặc định `[]`; không thay đổi snapshot hoặc quyết định cũ. Các lần duyệt L2 mới phải qua điều kiện xác minh từng chứng chỉ.

```powershell
dotnet ef database update --project VYGO_BE/VYGO.Infrastructure --startup-project VYGO_BE/VYGO_BE --configuration Release -- --environment Development
```

Khởi động lại API sau khi áp dụng migration. Cấu hình OCR tiếp tục dùng `Documents:Ocr:ScriptPath` và `Documents:Ocr:PythonPath` hiện có.

## Nguồn tham khảo

- [GLOBALG.A.P. Supply Chain Portal](https://globalgap.org/supply-chain-portal/)
- [ISO: cách xác minh chứng nhận được công nhận](https://www.iso.org/certification.html)
- [USDA: tra cứu cơ sở organic](https://www.ams.usda.gov/services/organic-certification/farms-operations)
- [USDA: chứng nhận organic và việc không có ngày hết hạn](https://www.ams.usda.gov/sites/default/files/media/NOP2603_OrganicCertificates.pdf)
- [EU TRACES: Organic operator certificates](https://webgate.ec.europa.eu/tracesnt/directory/publication/organic-operator/index)
- [BRCGS Directory](https://directory.brcgs.com/)
- [FDA: không cấp certificate of food facility registration](https://www.fda.gov/food/guidance-regulation-food-and-dietary-supplements/questions-regarding-whether-food-facilities-are-required-pay-registration-fees-and-private)

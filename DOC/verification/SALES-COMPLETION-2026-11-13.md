# Đợt hoàn thiện luồng giao dịch ngày 13/11/2026

Đọc [hướng dẫn vận hành hiện hành](../design/FAST-SALES-05-IMPLEMENTED-FLOW.md) để chạy thử. Biên bản này thay các dòng giới hạn tương ứng trong biên bản triển khai đầu, không sửa ý nghĩa các kết quả kiểm thử lịch sử.

## Chức năng bổ sung có FE, API và dữ liệu thật

| Phần | Hành vi đã triển khai |
| --- | --- |
| Nguồn đơn hàng | Gom nhiều báo giá tương thích vào một đơn; lưu nguồn từng dòng; giữ mỗi báo giá gốc cho một đơn trực tiếp; hủy nháp giải phóng tất cả nguồn; kiểm tra cạnh tranh lấy nguồn |
| Lượng nguồn | API lượng còn lại theo loại chứng từ, có tính nháp giữ nguồn; FE điền lượng còn lại và cho chọn dòng/lượng |
| Tiền theo đợt | Phân bổ giá trị ròng/thuế/phí từ nguồn; đợt cuối lấy chênh lệch làm tròn; kiểm tra tổng lượng và tổng tiền hóa đơn qua các tuyến |
| Hóa đơn trước giao | Lập hóa đơn từ đơn trước khi giao; hóa đơn không tự tăng lượng giao; chặn hai tuyến nhận cùng nghĩa vụ; không cho lập thêm hóa đơn vượt đơn qua tuyến xuất |
| Kiểm tra chất lượng | Phiếu Inspection từ lượng chưa đánh giá của phiếu nhận; Buyer xác nhận; không sửa phiếu nhận đã xác nhận |
| Khoản thu | Một khoản nhiều hóa đơn; một hóa đơn nhiều khoản; nháp giữ dư nhưng không tăng tiền đã thu; Seller xác nhận nguồn thực thu |
| Cọc | Nhận cọc từ đơn; tiền chưa phân bổ riêng; phân bổ sau vào hóa đơn đúng đơn, có version/idempotency; không tính thu hai lần |
| Hàng trả | Lập từ phiếu nhận, giới hạn lượng đã nhận; Seller xác nhận tiếp nhận; giữ nguồn và chứng từ thực tế |
| Điều chỉnh giảm | Đối ứng hóa đơn với hàng trả đã xác nhận, hoặc phần chưa giao đã được hai bên thống nhất đóng; kiểm tra lượng/tiền chưa dùng |
| Hoàn tiền | Lập từ khoản thu/cọc đã xác nhận; đảo đúng phân bổ hóa đơn; Buyer xác nhận thực nhận; giới hạn cả phiếu hoàn đang chờ |
| Chống ghi tiền trùng | Request key/payload, rowversion, transaction, khóa nghiệp vụ và kiểm tra trùng số tham chiếu theo nguồn phát hành |
| Vụ việc | Mở/đề xuất/chấp nhận/từ chối phương án; lý do treo riêng; bên còn lại chấp nhận; tải bằng chứng trên đơn; không bỏ treo thay việc giải quyết |
| Đóng phần còn lại | Hai bên đồng ý trên cùng tập chứng từ; lượng chưa giao lưu riêng; giữ nghĩa vụ hàng đã giao, hóa đơn và tiền |
| Hoàn tất | Đối soát lượng, chất lượng, hàng trả, hóa đơn, tiền, vụ việc; hai bên xác nhận cùng bằng chứng; `CompletedAt` khác đóng hành chính |
| Sau hoàn tất | Lập điều chỉnh hoặc mở vụ việc làm mở lại đối soát; không dùng lại đồng ý cũ khi đã mở lại |
| Đánh giá sản phẩm | Giao dịch mới dựa hoàn tất và lượng thực đạt; giữ căn cứ Completed RFQ cũ theo lịch sử |
| Ngoại tệ | Tỷ giá tham chiếu, ngày/nguồn; không mặc định tỷ giá 1 cho ngoại tệ; lưu qua revision/in và chứng từ kế thừa |
| Tra cứu | Tab tiến độ/đối soát, chứng từ liên quan, số dư theo nguyên tệ, lý do chưa đủ điều kiện hoàn tất; dữ liệu không đủ quyền vẫn bị lọc |
| Bảo toàn nháp | Giữ nội dung khi lỗi gửi; retry cùng key; cảnh báo trước rời link/đổi loại chứng từ khi còn nội dung chưa lưu |

## Kiểm chứng

- Toàn bộ backend: **227 đạt, 0 lỗi, 0 bỏ qua** tại `VYGO_BE/VYGO.Tests/TestResults/sales-completion-full.trx`. Các kiểm tra SQL chạy database test riêng, không seed giao dịch vào database local thật. Bao gồm ca mở lại đối soát rồi hủy điều chỉnh vẫn cần hai bên đồng ý mới.
- Kiểm thử nâng cấp: hạ schema về migration RFQ trong **database test dùng riêng**, nâng lại, kiểm tra khoản đã xác nhận/nháp/hủy, số tiền và nguồn. Không nâng trạng thái hay tạo tiền xác nhận giả. Đã đạt.
- Kiểm tra model/migration: không có model changes chưa có migration.
- Frontend TypeScript và production build đạt. Lint exit 0, còn warnings React/hooks hiện có; bundle chính còn lớn khoảng 966 kB trước gzip.
- `scripts/sales-settlement-browser-smoke.mjs`: đã đạt gom báo giá, lượng còn lại, thanh toán nhiều hóa đơn, phân bổ cọc/retry sau commit, đối soát, vụ việc, hai bên hoàn tất, VI/EN, rộng 320/375/768/1440px, không exception JavaScript.
- `scripts/sales-browser-smoke.mjs`: đã đạt kiểm tra compose, gửi lỗi/retry, trình/duyệt/phát hành, in, lịch sử và danh sách.
- Browser smoke dùng API giả lập để kiểm tra thao tác FE. Các bất biến về quyền, tiền/lượng, đồng thời và transaction được kiểm tra riêng bằng backend + SQL thật.

Lượt chạy lại Chrome cuối cùng (ba script RFQ/báo giá/đối soát) **không được thực thi** vì xét duyệt tự động hết hạn mức. Đây là lỗi không hoàn thành xét duyệt, không phải kết luận hành động không an toàn. Không ghi lượt này là đạt và không dùng cách khác để bỏ qua xét duyệt. Kết quả browser ở trên là từ các lượt đã thực thi trước đó; thay đổi cuối về nhãn, cảnh báo rời trang và một số nhánh server đã được build/test nhưng chưa có lượt Chrome lặp lại.

Ảnh: `.local/sales-reconciliation-1440.png`, `.local/sales-reconciliation-320.png`, `.local/sales-reconciliation-table-320.png`, `.local/sales-reconciliation-completed-vi-320.png`. Bảng rộng cuộn trong khung, ảnh viewport sau cuộn đã kiểm tra nhìn thấy nội dung bảng. Ảnh full-page có thể không vẽ nội dung của vùng cuộn nằm ngoài viewport của Chrome.

Một test temporal có sẵn từng gặp thời điểm INSERT/UPDATE trùng timestamp trên SQL nhanh; đã thêm đợi timestamp server tiến qua `PeriodStart` trước UPDATE trong test, không sửa logic sản phẩm hoặc bỏ assertion lịch sử.

## Database và chạy local

Các migration đã áp dụng local:

1. `20261113092157_CompleteSalesSettlement` — allocation, vụ việc, lượng đóng, thời điểm hoàn tất và nguồn hàng trả; backfill allocation từ Payment cũ, giữ nguyên trạng thái.
2. `20261113092450_SnapshotCompletedAcceptance` — lượng thực đạt làm căn cứ đánh giá sau hoàn tất.
3. `20261113093604_TrackSalesDocumentSources` — nguồn chứng từ và khóa báo giá trực tiếp; backfill nguồn cũ.
4. `20261113094040_SnapshotSalesExchangeRates` — tỷ giá tham chiếu, ngày/nguồn; không đoán tỷ giá cho chứng từ ngoại tệ cũ.

Không xóa/chuyển RFQ cũ thành giao dịch mới, không tạo giao dịch mẫu trong database thật. Chứng từ ngoại tệ chưa phát hành cần nhập đủ tỷ giá trước trình/phát hành; bản đã phát hành được giữ nguyên, muốn thay đổi đi qua revision.

Khởi động lại API đang debug ở Visual Studio để nạp bản mới, refresh FE. Chưa dừng/thay phiên debug của người dùng. Swagger được kiểm tra bằng TestServer/generator không phụ thuộc database; không khẳng định đã refresh trình duyệt đang mở của người dùng.

```powershell
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-restore -m:1 -p:UseSharedCompilation=false -c Settlement
dotnet ef database update --project VYGO_BE/VYGO.Infrastructure --startup-project VYGO_BE/VYGO_BE --configuration Settlement
npm --prefix VYGO_FE run build
npm --prefix VYGO_FE run lint
node scripts/sales-settlement-browser-smoke.mjs
```

## Phần còn lại của đặc tả tổng thể

Luồng chính đã có đường thực hiện đến hoàn tất và các nhánh ngoại lệ trên. **Chưa phải toàn bộ FAST hoặc tất cả mục 01–04 đã đạt.** Phần dưới vẫn chưa triển khai, không có lý do kỹ thuật để đánh dấu chúng đã xong:

| Phần | Phạm vi còn lại |
| --- | --- |
| Tích hợp ngoài | Adapter FAST/MISA, ngân hàng, e-invoice, callback/inbox, outbox email, retry/đối soát tự động; cần lựa chọn nhà cung cấp và tài liệu API trước phần phụ thuộc |
| Kho/kế toán | Sổ kho, kiểm tồn, quy đổi đơn vị thực, giá vốn, ghi sổ, bút toán/chênh lệch tỷ giá; hiện là chứng từ tham chiếu theo phương án D01 |
| RFQ nhiều Seller | Một nhu cầu nhiều người nhận, so sánh báo giá chuẩn hóa; RFQ hiện vẫn một Seller |
| Giá nâng cao | Pricebook, giá bậc, bộ/hàng tặng, chiết khấu kỳ và adjustment giá sau chốt; hiện nhập giá/chiết khấu theo phiếu |
| Tổ chức nâng cao | Buyer team, chi nhánh, hạn mức duyệt, ủy quyền có thời hạn, chính sách duyệt version theo tổ chức; hiện chọn tuyến duyệt trên phiếu |
| Công nợ toàn doanh nghiệp | Hạn mức nợ và tự treo theo dữ liệu nợ đầy đủ; hiện đối soát chứng từ VYGO, không tự suy dư nợ ngoài hệ thống |
| Báo cáo/thông báo | Dashboard tổng hợp toàn tổ chức, thông báo/read state/email. Hiện có sổ chứng từ và đối soát từng đơn |
| Ký số và hóa đơn pháp lý | Chữ ký số, chứng minh thẩm quyền đại diện, phát hành/thay thế/điều chỉnh hóa đơn thuế thực tế |
| Vận hành tải lớn | Khóa hiện toàn phân hệ để bảo đảm bất biến; cần phân vùng tổ chức và đo tải trước khi mở rộng; chưa có bộ SLA/load tests |

Các mục mở rộng là công việc còn lại, không được quy về chỉ thiếu API FAST/MISA. Biên bản này không tuyên bố đã nghiệm thu tất cả ca B/C/U của tài liệu 04.

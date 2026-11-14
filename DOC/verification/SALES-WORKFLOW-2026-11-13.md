# Triển khai luồng bán hàng có báo giá — 13/11/2026

**Bản ghi đợt đầu.** Phần RFQ dưới đây đã được thay tiếp theo yêu cầu chủ dự án: xem [RFQ theo chứng từ FAST](RFQ-FAST-REPLACEMENT-2026-11-13.md). Không dùng mô tả “giữ luồng RFQ cũ” trong bản ghi này để xác định hành vi hiện hành.

**Cập nhật mới nhất:** [đợt hoàn thiện luồng giao dịch](SALES-COMPLETION-2026-11-13.md) đã bổ sung gom báo giá, cọc/phân bổ, hàng trả/điều chỉnh/hoàn, vụ việc, kiểm tra chất lượng và hoàn tất. Các dòng “chưa có” tương ứng dưới đây là tình trạng lịch sử của đợt đầu.

## Phạm vi thực tế

Đã triển khai một luồng nghiệp vụ xuyên suốt FE + API + SQL theo cấu trúc FAST. Đây là bản đầu có chứng từ thương mại thật, không phải bản hoàn tất mọi cấu hình ERP và mọi mục mở rộng trong [đặc tả](../design/FAST-SALES-README.md).

```text
RFQ nội địa/quốc tế
  → Báo giá nháp → Trình → Duyệt → Phát hành → Buyer chấp nhận
  → Đơn trực tiếp HOẶC Hợp đồng khung → nhiều đơn con
  → Duyệt đơn → Buyer chấp nhận
  → Giao theo đợt → Buyer nhận/ghi lượng đạt và không đạt
  → Phiếu xuất tham chiếu → Hóa đơn tham chiếu
  → Khai báo thanh toán → Seller đối chiếu/xác nhận
  → Hai bên đề nghị/xác nhận đóng đơn
```

Có tuyến xuất trực tiếp hoặc hóa đơn trực tiếp từ đơn. Không trộn hai tuyến xuất/giao tạo ghi nhận trùng. Nhánh xuất trước hóa đơn qua đợt giao được kiểm tra xuyên suốt. Kho/hóa đơn/thu tiền trong bản này là chứng từ tham chiếu có nguồn và số chứng từ, chưa có kết nối trực tiếp ERP/ngân hàng/nhà hóa đơn.

## Đã có

| Nhóm | Hành vi |
| --- | --- |
| RFQ | Giữ luồng cũ; thêm điều kiện cấu trúc: thị trường, tiền, địa điểm, ngày cần, hạn phản hồi, thanh toán, đóng gói; hai bên gửi trao đổi |
| Báo giá | Dòng hàng, giá, chiết khấu dòng/phiếu, xử lý thuế, phí có thuế riêng, điều kiện giao/thanh toán, hiệu lực, ghi chú nội bộ và chia sẻ |
| Duyệt | Chủ tài khoản tự duyệt; nhân sự được mời bằng tài khoản có sẵn và nhận lời; vai trò Operator/Approver; tuần tự, song song All/Any; trả sửa; thu hồi quyền |
| Phát hành | Bản đã gửi không sửa trực tiếp; revision mới và thay thế; quyết định Buyer theo đúng version; lưu snapshot phát hành |
| Đơn/hợp đồng | Một báo giá gốc chỉ cho một đơn trực tiếp hoạt động; hợp đồng cho nhiều đơn; nháp giữ lượng nguồn; hủy nháp giải phóng nguồn |
| Giao nhận | Giao một phần, nhận một phần; lượng đạt/không đạt/chờ kiểm tra tách riêng; Order xem được lượng giao/nhận/đạt |
| Tài chính tham chiếu | Số/nguồn ERP, hóa đơn theo lượng, khoản thu một phần, chặn vượt dư kể cả nháp; Buyer khai báo chưa được coi là đã thu |
| Treo/đóng | Nhiều lý do treo, bỏ từng lý do có quyền; đơn/hợp đồng cần bên đối tác xác nhận đóng; đóng không xóa khoản nợ |
| Tệp/in | PDF/PNG/JPEG tối đa 5 MB/tệp, 10 tệp; phạm vi nội bộ/chia sẻ; API tải có quyền; bản in dựng từ danh sách trường chia sẻ, escape HTML |
| Bảo toàn | Idempotency, rowversion, SQL transaction/application lock, unique index nguồn báo giá trực tiếp, audit sự kiện, không xóa chứng từ đã dùng |
| Review | RFQ cũ giữ căn cứ lịch sử; giao dịch mới có thể mở review sau đơn đóng và có nhận hàng đạt; không dùng RFQ phản hồi để giả định mua hàng |
| FE | Thanh công cụ, đầu phiếu, tab, bảng dòng và footer theo phong cách FAST; VI/EN, tìm/lọc/phân trang, retry giữ nội dung, bản in/PDF bằng trình duyệt |

Ngày hết hạn báo giá không làm mất khả năng thực hiện đơn đã chốt hoặc đơn con của hợp đồng đã chấp nhận. Có thể ghi nhận thu tiền hóa đơn sau khi đơn thương mại đã đóng. Đơn hoàn thành lượng xuất và tình trạng thu tiền không bị gộp thành một trạng thái.

## Chỗ vào giao diện

- Seller: **Bán hàng & chứng từ** → `/seller/sales`.
- Buyer: **Báo giá & đơn hàng** → `/buyer/sales`.
- Seller mở RFQ đã nhận → **Lập giấy báo giá**.
- Lưu nháp → Trình duyệt → Duyệt (chủ tài khoản hoặc người được phân công) → Phát hành báo giá.
- Buyer mở báo giá nhận được → Chấp nhận điều kiện; Seller mở lại để lập hợp đồng/đơn.
- Các bước sau dùng nút **Lập …** trên chứng từ nguồn đã đủ điều kiện.
- Tệp đính kèm: lưu nháp trước, mở tab Tệp đính kèm khi không ở chế độ sửa để tải tệp.
- Team: **Nhân sự & quyền duyệt**, mời email tài khoản đã đăng ký; nhân sự mở cùng phân hệ và nhận lời. Chủ doanh nghiệp thu hồi được quyền. Khi tuyến duyệt bị thiếu người, chủ doanh nghiệp có thể trả sửa để cấu hình lại.

Hiện FE dùng một phiếu nguồn mỗi lần tạo chứng từ. Việc gộp nhiều báo giá vào cùng đơn chưa có ở bản này.

## Database và chạy ứng dụng

Đã áp dụng vào database local theo cấu hình dự án:

1. `20261113074734_AddSalesDocumentWorkflow`.
2. `20261113075326_AddStructuredRfqTerms`.
3. `20261113075741_ProtectDirectQuotationConversion`.

Không tạo dữ liệu đơn/báo giá minh họa trong database thật. Không tự chuyển RFQ cũ thành đơn/báo giá. Ứng dụng vẫn không tự migrate khi khởi động.

Nếu đang debug API trong Visual Studio, **khởi động lại API để nạp controller/service mới**, rồi refresh FE. Không dừng hoặc thay phiên debug của người dùng trong đợt này. Lệnh cho môi trường khác:

```powershell
dotnet ef database update --project VYGO_BE/VYGO.Infrastructure --startup-project VYGO_BE/VYGO_BE
```

Migration đã kiểm chứng trên SQL test riêng trước khi áp dụng local. Việc nâng cấp môi trường khác cần dùng đúng cấu hình kết nối và quy trình backup của môi trường đó.

## Kiểm chứng

| Kiểm tra | Kết quả |
| --- | --- |
| Toàn bộ integration tests backend | **199 đạt, 0 lỗi, 0 bỏ qua** |
| Tests mới SalesWorkflowTests | 14 ca, gồm 3 biến thể tuyến duyệt; SQL thật trong database test riêng |
| Frontend TypeScript + production build | Đạt; còn cảnh báo bundle lớn |
| Frontend lint | Exit 0; có warning React/hooks, gồm warning set-state-in-effect tại màn mới |
| `scripts/sales-browser-smoke.mjs` | Đạt: Buyer gửi RFQ với điều kiện cấu trúc, compose báo giá từ RFQ, điều kiện quốc tế, lỗi lưu/thử lại cùng key, trình/duyệt/phát hành, lịch sử, bản in, danh sách, VI/EN |
| Kích thước browser | 320, 375, 768, 1440px; không tràn ngang toàn trang, không exception JS chưa bắt |

Browser smoke dùng API giả lập; kiểm tra quyền, số lượng, tiền, SQL concurrency và giao dịch xuyên suốt nằm trong integration tests, không suy ra từ mock FE. Bản browser smoke xác nhận phong cách và thao tác theo đặc tả, không chứng minh giống mọi màn FAST từng pixel.

Đã thử chạy lại script cũ `trade-browser-smoke.mjs`; script dừng tại selector `.buyer-needs-card` của trang hồ sơ Buyer trước khi tới RFQ, do cấu trúc trang hiện tại đã khác fixture cũ. Không ghi nhận script cũ là đạt. Luồng RFQ mới được kiểm tra trong `sales-browser-smoke.mjs`; chưa sửa hàng loạt bộ selector hồ sơ không thuộc đợt này.

Lệnh kiểm tra đã dùng:

```powershell
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-restore -m:1 -p:UseSharedCompilation=false -c SalesWorkflow
npm --prefix VYGO_FE run build
npm --prefix VYGO_FE run lint
node scripts/sales-browser-smoke.mjs
```

TRX: `VYGO_BE/VYGO.Tests/TestResults/sales-full-regression.trx`.
Ảnh browser: `.local/sales-new-1440.png`, `.local/sales-new-320.png`, `.local/sales-register-1440.png`, `.local/sales-register-vi-320.png`, `.local/sales-published-history.png`.

## Giới hạn còn lại so với đặc tả tổng thể

Các mục sau **chưa được triển khai**, không được coi bản này đã hoàn thành chúng:

| Mục | Tình trạng |
| --- | --- |
| Kết nối FAST/MISA, webhook/outbox email, ngân hàng, phát hành hóa đơn điện tử | Chưa có adapter/tài khoản tích hợp; chỉ lưu chứng từ tham chiếu và xác nhận thủ công có quyền |
| Tồn kho thật, sổ kho, tồn âm, giá vốn, ghi sổ/công nợ đầy đủ | Chưa có; phiếu xuất hiện tại không tạo biến động kho |
| Gom nhiều báo giá vào một đơn, RFQ nhiều Seller và bảng so sánh chuẩn hóa | Chưa có; mỗi chứng từ một nguồn, RFQ một Seller |
| Một khoản thu phân bổ nhiều hóa đơn, đặt cọc chưa gắn hóa đơn, hoàn tiền/đối ứng | Chưa có; mỗi khoản thu hiện tham chiếu một hóa đơn, có nhiều khoản thu trên một hóa đơn |
| Danh mục giá tự động, ngưỡng lượng/chiết khấu kỳ, bộ/hàng tặng | Chưa có engine; nhập giá và CK dòng/phiếu thủ công, phải xác nhận lại khi chốt |
| Phê duyệt theo hạn mức/chi nhánh, ủy quyền có thời hạn, Buyer có team riêng | Chưa có; đội hiện tại thuộc chủ tài khoản Seller, tuyến người duyệt chọn trên phiếu |
| Tự treo theo công nợ toàn doanh nghiệp | Chưa có nguồn công nợ đầy đủ; chỉ treo thủ công, không giả định dư nợ |
| Tranh chấp và điều chỉnh chứng từ sau chốt | Chưa có module đối ứng đầy đủ; chặn sửa trực tiếp và giữ các trạng thái/lý do treo |
| Bộ báo cáo tổng hợp và thông báo đã đọc | Hiện có danh sách lọc và lịch sử; chưa có dashboard báo cáo/thông báo chuyên biệt |
| Điều khoản giao kết, ký điện tử và thẩm quyền pháp lý tổ chức | Nút chấp nhận ghi nhận quyết định có xác nhận; chưa tích hợp chữ ký số hay tự chứng minh quyền đại diện |

Application lock hiện bao quanh các lệnh bán hàng trên toàn hệ thống để ưu tiên tính đúng đắn. Khi tăng tải cần phân vùng theo tổ chức với thứ tự khóa nhất quán và kiểm tra tải; không bỏ khóa khi chưa có cơ chế thay thế. Các bảng sự kiện không có API sửa/xóa, nhưng chưa có trigger bất biến như bảng quyết định xác minh cũ; cần thêm chính sách database khi vận hành với quyền truy cập ngoài ứng dụng.

Những giới hạn trên là phần việc còn lại của đặc tả lớn; không thể dùng kết quả 199 test để tuyên bố đã hỗ trợ toàn bộ FAST hoặc đã sẵn sàng cho mọi giao dịch kế toán/quốc tế.

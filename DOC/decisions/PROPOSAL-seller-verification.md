# Đề xuất luồng thẩm định hồ sơ Seller

> Quy tắc hiện hành từ 11/11/2026: [ADR-0006](ADR-0006-admin-review-l1.md) yêu cầu Admin đối chiếu/phê duyệt cả L1 và L2. Các mô tả tự cấp L1 bên dưới là thiết kế lịch sử, đã bị thay thế.

Ngày: 10/11/2026. Trạng thái: **đã triển khai P0 theo ADR-0004; còn các phần mở rộng**.

**Cập nhật triển khai:** phần Buyer/Seller onboarding, L1 tự động và Admin xét L2 đã triển khai theo [ADR-0004](ADR-0004-onboarding-verification.md). Tài liệu bên dưới giữ phần thiết kế tổng thể; các mục L3, OCR, Object Storage adapter và job định kỳ vẫn là hướng mở rộng. API và giới hạn thực tế được ghi tại ADR-0004.

## 1. Căn cứ và phạm vi

- Tài liệu chính: [Đặc tả VYGO v1.0](../VYGO_Dac_ta_Thiet_ke_ky_thuat_DATN_v1.0.docx), §5.3, §12.1–12.5, INV-05–07 và vấn đề mở D-11.
- [Đề xuất VYBE Trade](../VYBE_Trade_Proposal_FINAL_DaiHocDuyTan.docx) là tham khảo: review thủ công P0, OCR/AI P1; ưu tiên đặc tả VYGO khi có khác biệt.
- [ADR-0003](ADR-0003-suppliers.md): Seller không tự sửa TrustLevel; tài liệu private không nằm trong public DTO.
- [Seller onboarding hiện tại](../verification/SELLER-ONBOARDING.md): dữ liệu/tệp mới lưu trong trình duyệt, chưa gửi Admin, chưa OCR hay đối chiếu nguồn ngoài.
- Hai ảnh người dùng cung cấp dùng làm tham khảo bố cục tải tệp và xem tài liệu; số liệu, dấu đỏ và nhãn xác minh trong ảnh không phải kết quả thẩm định của VYGO.
- **Điều chỉnh nghiệp vụ theo chủ dự án ngày 10/11/2026:** L1 tự động cấp khi Seller nộp đủ giấy tờ theo loại người bán và tệp qua kiểm tra kỹ thuật của backend; không cần Admin duyệt. L2–L3 vẫn do Admin thẩm định. Quy tắc này thay thế phần yêu cầu Admin duyệt L1 trong đề xuất trước và các tài liệu tham chiếu. Đây là quy tắc backend, không phải AI tự phê duyệt.

Mục tiêu P0 đề xuất: Seller nộp giấy tờ cơ bản → backend tự cấp L1 khi đủ hồ sơ; Seller đề nghị L2/L3 → Admin xem tài liệu gốc, kiểm tra thủ công → quyết định có bằng chứng → cập nhật Trust Profile. OCR không phải điều kiện cấp L1 hoặc vận hành review L2–L3.

## 2. Khoảng trống trong mã hiện tại

| Hiện trạng | Hệ quả / thay đổi cần có |
| --- | --- |
| `SellerOnboardingPage.tsx` hoàn tất bằng cờ `completed` ở localStorage | Tách hoàn tất onboarding khỏi gửi hồ sơ thẩm định; chỉ báo đã gửi khi API xác nhận |
| `sellerOnboarding.ts` lưu tệp qua IndexedDB | Admin trên thiết bị khác chưa đọc được; cần API metadata và kho tệp private phía server |
| `SellerFilePicker.tsx` mở Blob URL ở tab mới | Có thể bổ sung modal theo mẫu, nhưng phải hiển thị PDF/ảnh gốc |
| `/admin` chỉ có workspace chung | Cần hàng đợi L2–L3 và trang chi tiết case có quyết định, checklist, lịch sử; L1 không vào hàng đợi duyệt |
| `SellerProfile` có `TrustLevel`, `VerifiedAt`, chưa có case/evidence/history | Cần mô hình bằng chứng và cập nhật cấp trong giao dịch server |
| Onboarding và `/seller/profile` đang là hai luồng độc lập | Case phải gắn một SellerProfile của owner; không tự công khai hồ sơ khi gửi/duyệt |
| Bắt buộc ĐKKD và MST cho mọi loại hình | Cần phân nhánh doanh nghiệp/HTX/nông dân; giấy tờ nông dân theo D-11 còn phải chốt |
| Chứng nhận có tên/số/đơn vị cấp/ngày hết hạn nhưng chưa có phạm vi/ngày cấp | Cần bổ sung phạm vi sản phẩm/thị trường và ngày hiệu lực để Admin đánh giá |

## 3. Điều kiện cấp và cách diễn đạt

| Cấp | Căn cứ theo đặc tả | Cách áp dụng đề xuất |
| --- | --- | --- |
| L0 | Thông tin tự khai | Hiển thị “Chưa xác minh”; không diễn giải là không uy tín |
| L1 | Doanh nghiệp/HTX: giấy tờ pháp lý và MST khi áp dụng; nông dân: giấy tờ phù hợp loại hình | Backend tự động cấp khi đủ giấy tờ và tệp qua kiểm tra kỹ thuật; không cần Admin, OCR hoặc nguồn tra cứu ngoài |
| L2 | Bằng chứng bổ sung liên quan, còn hiệu lực, đúng phạm vi | Admin duyệt; đề xuất yêu cầu nền tảng L1 còn hiệu lực và bằng chứng đáp ứng checklist theo phạm vi; không tính bằng số lượng chứng nhận |
| L3 | Tham chiếu nâng cao, ví dụ chứng từ XNK đã che thông tin nhạy cảm và đối tác tham chiếu | Admin duyệt; chỉ triển khai cấp thật khi có chính sách và case thật; case mô phỏng phải có nhãn DEMO và không phát hành claim công khai thật |

Điều kiện tự cấp L1: Seller xác nhận nộp đủ giấy tờ cơ bản theo checklist, thông tin bắt buộc đầy đủ, tệp đã được lưu thành công phía server và qua kiểm tra kỹ thuật (không rỗng, đúng định dạng/nội dung tệp, trong giới hạn dung lượng). Backend ghi quyết định tự động và cập nhật cấp ngay sau khi đạt các điều kiện này. Thiếu giấy tờ hoặc tệp lỗi thì trả mục cần bổ sung và giữ cấp hiện tại, không chuyển sang chờ Admin. Nếu đang ở L2/L3 thì không hạ về L1 chỉ vì nộp lại hồ sơ cơ bản.

Nhãn L1: **“L1 – Đã nộp giấy tờ cơ bản”**, kèm cách cấp “Tự động theo hồ sơ đã nộp”. L1 không có nghĩa tài liệu đã được Admin kiểm tra tính xác thực hoặc đã đối chiếu cơ quan cấp. OCR/tra cứu ngoài nếu có được hiển thị riêng, không là điều kiện bắt buộc cho L1.

L1 → L2 là thay đổi mức kiểm tra, không phải phép cộng “ĐKKD +1, ba chứng nhận +2”. Một hoặc nhiều chứng nhận chỉ được chấp nhận nếu đủ tiêu chí của phạm vi được xét. Không mặc định GlobalG.A.P./HACCP/Organic là bắt buộc cho mọi sản phẩm hay mọi thị trường.

Mọi badge cần kèm ý nghĩa: “Cấp xác minh phản ánh bằng chứng VYGO đã kiểm tra trong phạm vi và thời điểm ghi nhận; không phải bảo lãnh chất lượng hay giao dịch.”

## 4. Luồng Seller

1. **Thông tin chủ thể:** xác định loại người bán, lưu hồ sơ server với trạng thái nháp; dữ liệu trình duyệt chỉ hỗ trợ khôi phục. Gắn một SellerProfile thuộc tài khoản hiện tại, không tự bật công khai.
2. **Sản phẩm và phạm vi:** chọn sản phẩm/thị trường muốn được kiểm tra. Không dùng thị trường tự khai như bằng chứng đã xác minh.
3. **Giấy phép và chứng nhận:** hệ thống tự xác định cấp dự kiến theo bằng chứng đã tải, không có thao tác chọn cấp. Không có giấy tờ cơ bản giữ L0; đủ giấy tờ cơ bản chuyển luồng L1; có thêm chứng nhận chuyển luồng xét L2. Backend kiểm tra checklist theo loại người bán/phạm vi/phiên bản chính sách trước khi cấp hoặc tạo hồ sơ thẩm định.
4. **Tải tệp:** PDF/PNG/JPG tối đa 15 MB mỗi tệp theo giao diện hiện tại; server kiểm tra lại dung lượng, nội dung/định dạng thực, quyền sở hữu và hash. Chỉ đưa tệp đã xử lý an toàn, có thể đọc vào bộ hồ sơ gửi duyệt.
5. **Xem lại và gửi:** hiển thị dữ liệu tự khai, danh sách bằng chứng, các mục còn thiếu và cam kết. Với L1, nút “Xác nhận nộp giấy tờ” → backend kiểm tra đủ hồ sơ → tự cấp L1 và trả quyết định/cấp hiện tại. Với L2/L3, nút “Gửi hồ sơ thẩm định” → API trả mã hồ sơ, trạng thái chờ Admin và thời điểm nhận. Hồ sơ đề nghị L2/L3 có đủ giấy tờ cơ bản được backend cấp L1 trước trong lúc chờ duyệt cấp cao hơn. Lỗi mạng giữ nháp và cho thử lại mà không tạo case/quyết định trùng.
6. **Theo dõi:** L1 hiển thị kết quả tự động, không có trạng thái chờ Admin. L2/L3 hiển thị trạng thái, từng yêu cầu bổ sung và lý do quyết định. Chỉ hiện thời gian xử lý dự kiến khi đã có chính sách vận hành.
7. **Bổ sung:** thay tệp bằng phiên bản mới, trả lời theo từng mục và gửi lại; giữ nguyên bộ hồ sơ từng được Admin xem. Không ghi đè tệp đã nộp.

“Hoàn tất hồ sơ” chỉ lưu thông tin. Chỉ backend cấp L1 sau khi xác nhận nộp đủ giấy tờ; frontend không tự gán cấp khi chọn tệp. “Gửi hồ sơ thẩm định” áp dụng cho L2/L3 và phải có xác nhận từ backend. Các hành động này không tự công khai hồ sơ.

## 5. Màn hình tải lên và xem tài liệu theo mẫu

Phần đầu bước tài liệu hiển thị **cấp độ thẩm định dự kiến** và số tệp thực tế; cấp này tự cập nhật khi thêm/xóa giấy tờ, không có bộ chọn cấp. Với L1, sau khi backend cấp thành công hiển thị “L1 – Đã nộp giấy tờ cơ bản · Cấp tự động”. Với L2, khi đủ checklist ghi “Đủ thông tin để gửi thẩm định”; khi gửi thành công ghi “Hiện tại: L1 · L2 chờ Admin thẩm định”. Cấp dự kiến chưa phải kết quả duyệt. L3 chưa mở luồng cấp thật trong P0.

Mỗi thẻ tệp gồm tên, dung lượng, thời điểm server nhận và trạng thái. Metadata quan trọng gồm loại giấy tờ, chủ thể, mã số/số chứng nhận, đơn vị cấp, ngày cấp/hiệu lực, ngày hết hạn khi áp dụng và phạm vi. Giấy không có thời hạn phải phân biệt với ngày hết hạn bị bỏ trống; không đặt ngày hết hạn giả để vượt validation.

Modal xem tài liệu:

- Header: tên tài liệu, phiên bản, trạng thái xét duyệt; có nút đóng và hỗ trợ Escape/focus/khóa cuộn nền.
- Nội dung chính: PDF/ảnh gốc, cuộn/thu phóng; màn hình nhỏ xếp thành một cột. Khi trình duyệt không xem PDF được, có hành động mở/tải bản gốc dành cho người có quyền.
- Bảng thông tin: phân biệt **Seller khai báo**, **OCR trích xuất** và **Admin xác nhận**. Chỉ hiển thị nguồn đã có dữ liệu thật; L1 tự động không có phần Admin xác nhận, P0 chưa có OCR không tạo kết quả OCR giả.
- Kết quả đối chiếu theo từng trường: khớp, khác biệt, chưa có dữ liệu hoặc cần kiểm tra; kèm nguồn, thời điểm và người/cơ chế kiểm tra.
- Footer ghi đúng quyền truy cập nội bộ; không gắn dấu cơ quan nhà nước, tem chứng thực hoặc tuyên bố đạt ISO/IEC 27001 khi chưa có căn cứ.

Thay nhãn trong mẫu theo thực tế:

| Nhãn tham khảo | Nội dung phù hợp |
| --- | --- |
| “Đã xác thực OCR” | “Đã trích xuất bằng OCR — chờ kiểm tra”, chỉ khi có kết quả OCR thật |
| “Khớp 100% Cổng thông tin Quốc gia” | Kết quả từng trường, nguồn và thời điểm thật; chưa tra cứu thì “Chưa đối chiếu nguồn ngoài” |
| “L2 dự kiến” theo số tệp | “Cấp đề nghị: L2 — chờ Admin thẩm định” |
| Chứng thư dựng lại từ dữ liệu form và dấu đỏ | Bản scan gốc và bảng thông tin có nhãn nguồn dữ liệu |

## 6. Luồng cấp tự động, Admin và trạng thái

**L1:** backend kiểm tra checklist và tệp đã lưu → ghi quyết định `System / Rules / Approve` → cập nhật L1 cùng lịch sử. Không đưa L1 vào hàng đợi Admin. Admin vẫn có thể thu hồi cấp đã cấp nếu phát hiện vấn đề, với lý do và lịch sử riêng.

**L2–L3:** Admin mở hàng đợi → nhận xử lý → xem bộ hồ sơ tại phiên bản đã gửi → kiểm tra từng bằng chứng → lưu nhận xét/nguồn đối chiếu → chọn **Duyệt / Yêu cầu bổ sung / Từ chối**.

Checklist tối thiểu: tài liệu đọc được; chủ thể khớp hồ sơ; số giấy/MST và đơn vị cấp đã đối chiếu; ngày hiệu lực phù hợp; phạm vi liên quan sản phẩm/thị trường; nguồn kiểm chứng và kết luận được lưu. Nếu phát hiện tài liệu giả hoặc không đủ cơ sở xác minh, quyết định phải ghi rõ lý do. Admin không tự duyệt hồ sơ do mình sở hữu.

Trạng thái case đề xuất (hồ sơ thiếu/tệp lỗi bị chặn ở bước gửi, vẫn ở Draft):

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted: Seller gửi hợp lệ
    Submitted --> Approved: L1 - backend tự cấp theo quy tắc
    Submitted --> UnderReview: L2/L3 - Admin nhận xử lý
    UnderReview --> ChangesRequested: Yêu cầu bổ sung
    ChangesRequested --> Submitted: Seller gửi phiên bản mới
    UnderReview --> Approved: Duyệt có bằng chứng
    UnderReview --> Rejected: Từ chối có lý do
```

Case Approved/Rejected giữ nguyên lịch sử. Muốn xét lại tạo case mới có liên kết case trước. Khi gửi lại sau bổ sung, tạo revision bất biến; quyết định phải chỉ rõ revision được duyệt.

Tách ba nhóm trạng thái:

- **Xử lý tệp/OCR:** đang tải, sẵn sàng, lỗi; OCR có trạng thái riêng và có thể chưa được bật.
- **Xét duyệt:** chưa xét, được chấp nhận, yêu cầu bổ sung, bị từ chối, bị thay thế.
- **Hiệu lực bằng chứng/quyền xác minh:** chưa hiệu lực, còn hiệu lực, hết hạn, bị thu hồi.

Case đã từng được duyệt không bị sửa thành chưa từng được duyệt khi bằng chứng hết hạn. Hệ thống thêm sự kiện hết hạn/thu hồi và tính lại quyền xác minh hiện tại dựa trên bằng chứng còn hiệu lực. Gửi case nâng L1 lên L2 không làm mất L1 hiện tại nếu căn cứ L1 vẫn hợp lệ.

## 7. Dữ liệu và API đề xuất

| Thành phần | Dữ liệu chính |
| --- | --- |
| VerificationCase + SubmissionRevision | SellerProfileId, RequestedLevel, ReviewMode (Automatic/Manual), scope, PolicyVersion, status, snapshot thông tin/tệp đã gửi, SubmittedAt, AssignedAdminId (null với L1 tự động), RowVersion |
| EvidenceDocument + EvidenceVersion | loại, chủ thể, số giấy, đơn vị cấp, ngày cấp/hiệu lực/hết hạn, scope, ObjectKey private, MIME, size, SHA-256, version, review status |
| EvidenceReview / SourceCheck | EvidenceVersionId, người kiểm tra, kết luận, nguồn tham chiếu, thời điểm, lý do; tách nhận xét nội bộ và nội dung Seller được xem |
| VerificationDecision | CaseId, revision, ActorType (System/Admin), AdminId (chỉ bắt buộc với ActorType=Admin), DecisionMethod (Rules/Manual), PolicyVersion, Approve/Reject/RequestChanges, cấp/phạm vi được cấp, bằng chứng tham chiếu, lý do, thời điểm |
| TrustLevelHistory / VerificationGrant | cấp/phạm vi trước và sau, quyết định làm căn cứ, hiệu lực, sự kiện hết hạn/thu hồi |
| DocumentExtraction (P1) | EvidenceVersionId, provider/model, trường trích xuất, confidence, nguồn/vị trí, flags; không có quyền cấp TrustLevel |

Các endpoint đã có trong đặc tả: `POST /api/v1/verification/cases`, `POST /api/v1/verification/cases/{id}/evidence`, `GET /api/v1/seller/verification`.

Các endpoint bổ sung đề xuất:

- `GET /api/v1/verification/requirements`: checklist theo loại người bán/cấp/phạm vi; trả phiên bản chính sách.
- `POST /api/v1/verification/cases/{id}/submit`: kiểm tra checklist và khóa snapshot; L1 đủ điều kiện thì tự cấp, L2/L3 vào hàng đợi Admin và bảo đảm nền tảng L1 khi đủ hồ sơ cơ bản; hỗ trợ idempotency, trả cấp hiện tại và quyết định/trạng thái case.
- `GET /api/v1/verification/cases/{id}`: Seller owner hoặc Admin, dữ liệu theo quyền.
- `POST /api/v1/verification/evidence/{id}/access`: cấp URL xem/tải có thời hạn sau kiểm tra quyền; không trả ObjectKey trong public API.
- `GET /api/v1/admin/verification/cases`: hàng đợi L2/L3 lọc theo trạng thái, cấp đề nghị, ngày nhận; lịch sử L1 có thể xem riêng để tra soát, không yêu cầu nhận duyệt.
- `POST /api/v1/admin/verification/cases/{id}/claim`: nhận xử lý có kiểm soát cạnh tranh.
- `POST /api/v1/admin/verification/cases/{id}/decisions`: quyết định kèm revision, ExpectedVersion, lý do và danh sách bằng chứng.
- `POST /api/v1/admin/verification/grants/{id}/revoke`: thu hồi có lý do, thêm lịch sử và tính lại cấp hiện tại.

Backend lấy owner/Admin từ phiên xác thực, không nhận owner, actor phê duyệt hoặc trust tùy ý từ client. Quyết định System cho L1 chỉ được tạo bởi quy tắc backend; quyết định L2/L3 bắt buộc Admin có quyền. Mỗi quyết định kiểm tra lại quyền, trạng thái, phiên bản và điều kiện tương ứng. Trong cùng giao dịch SQL: lưu quyết định + history + cấp hiện tại; 409 khi phiên bản đã bị thay đổi. Gửi lại cùng hồ sơ không tạo thêm quyết định L1 hoặc hạ cấp đang có. Quyết định không có API sửa/xóa; điều chỉnh bằng sự kiện/quyết định mới.

Tệp lưu trong Object Storage private qua abstraction; môi trường dev có thể dùng kho tương thích chạy cục bộ. Chỉ lưu metadata trong SQL. Public Trust Profile trả cấp, phạm vi, thời điểm, hiệu lực và mô tả bằng chứng được phép công khai; không mặc định công khai scan/MST/định danh cá nhân hay nguồn tham chiếu nhạy cảm.

## 8. Hết hạn, thu hồi và thay đổi hồ sơ

- Job chạy định kỳ ghi nhận hết hạn, thông báo và tính lại cấp theo chính sách; xử lý lặp không tạo sự kiện trùng.
- Đường đọc badge cũng kiểm tra thời hạn để tránh vẫn hiển thị cấp hết hiệu lực khi job chậm.
- Thu hồi tạo bản ghi mới, không xóa quyết định cũ. Cấp giảm dựa trên bằng chứng còn hợp lệ, không mặc định mọi trường hợp đều về L0.
- Thay đổi chủ thể, MST hoặc phạm vi ảnh hưởng bằng chứng phải kích hoạt đánh giá lại; sửa mô tả thông thường không tự nâng/hạ cấp.
- Thay tệp không kế thừa trạng thái duyệt của tệp cũ. Bằng chứng cũ vẫn được giữ theo chính sách lưu trữ/audit.

## 9. Thứ tự triển khai và tiêu chí kiểm tra

1. **P0 – Nền dữ liệu và tệp:** hợp nhất liên kết SellerProfile/onboarding, checklist versioned, private upload/download, case/revision/evidence, authorization và migrations.
2. **P0 – Seller và Admin:** gửi/theo dõi/bổ sung, modal tài liệu gốc, tự cấp L1 theo checklist; hàng đợi L2/L3, checklist review thủ công, quyết định và lịch sử.
3. **P0 – Trust Profile:** cập nhật cấp theo quyết định, hiệu lực/thu hồi, phạm vi và disclaimer trên danh bạ/chi tiết.
4. **P1 – OCR/AI:** xử lý nền, confidence và vị trí trích xuất, so khớp có nguồn, risk flags giải thích được; OCR lỗi không chặn L1 đủ hồ sơ và vẫn cho Admin xét L2/L3 thủ công.

Kiểm tra trước khi nghiệm thu: đủ giấy tờ cơ bản thì backend tự cấp L1 không cần Admin/OCR; thiếu tệp hoặc tệp lỗi giữ cấp hiện tại và báo mục cần bổ sung; chọn tệp mới trên trình duyệt chưa làm đổi cấp; L1 không vào hàng đợi Admin; gửi L2/L3 đủ hồ sơ cơ bản được L1 trong khi chờ duyệt; gửi lặp không tạo case/quyết định L1 trùng hoặc hạ cấp đang có; Seller A không đọc tài liệu Seller B; Buyer/Guest không truy cập scan; giả request cấp L2/L3 hoặc actor System bị chặn; hai Admin không duyệt đè; bổ sung không ghi đè snapshot; quyết định và cấp cập nhật nguyên tử; chứng nhận hết hạn/thu hồi không còn badge hiệu lực; OCR không tự cấp L2/L3; tải lại/đổi thiết bị vẫn thấy hồ sơ server; modal và form dùng được trên mobile, bàn phím và hai ngôn ngữ.

Các chính sách còn cần chốt trước khi áp dụng thật: bộ giấy tờ L1 cho nông dân (D-11); tiêu chí L2 theo từng phạm vi; nguồn tra cứu được phép và cách lưu chứng cứ kiểm tra; bằng chứng/tham chiếu đủ cho L3; thời hạn review/gia hạn, quyền xem và thời gian giữ tài liệu. Các mục này là quyết định nghiệp vụ, không suy ra từ hình mẫu hoặc số lượng tệp.

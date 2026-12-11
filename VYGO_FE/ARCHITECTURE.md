# Cách tổ chức và tìm code frontend

Frontend được chia theo **chức năng nghiệp vụ**. Khi sửa một chức năng, bắt đầu ở `src/features/<chức-năng>/`, sau đó tìm theo loại file.

```text
src/
  main.tsx                    # Khởi tạo React, nạp CSS theo thứ tự hiện tại
  app/
    App.tsx                   # Khai báo route và provider toàn ứng dụng
    lazyPages.ts              # Các trang tải lười (React.lazy) mà App.tsx dùng
    layout/                   # Khung trang, header, footer, hiệu ứng trang công khai
    styles/                   # CSS nền và giao diện chung của ứng dụng
  features/
    auth/                     # Đăng nhập, đăng ký, phiên, bảo mật và route guard
    banking/                  # Tài khoản nhận tiền, cấu hình ngân hàng, khung hộp thoại chuyển khoản
    catalog/                  # Danh sách, chi tiết, chỉnh sửa và đánh giá sản phẩm, email sản phẩm
    guide/                    # Hướng dẫn sử dụng và hiệu ứng lật trang
    onboarding/               # Hồ sơ Buyer/Seller, giấy tờ, OCR, xác minh L1–L3
    overview/                 # Trang chủ và các phần giới thiệu
    plans/                    # Trang gói dịch vụ
    suppliers/                # Nhà cung cấp, hồ sơ và gian hàng
    system/                   # Kiểm tra kết nối, trang lỗi và thông báo route
    trade/                    # Matching, RFQ, báo giá, đơn hàng, thanh toán, chat
    workspace/                # Khu vực Buyer/Seller/Admin, điều hướng và dashboard
  shared/
    api/                      # HTTP client và xử lý lỗi HTTP chung
    components/
      dialogs/                # ConfirmDialog, NoticeDialog
      forms/                  # Lookup, chọn quốc gia/ngành hàng, nhập ngày giờ
      icons/                  # OverviewIcon, LanguageFlag
      notifications/          # ToastNotice
      tables/                 # FilterableTable, ListCount và tìm kiếm bảng
    data/                     # Dữ liệu nền dùng chung, ví dụ quốc gia
    i18n/                     # LocaleProvider, từ điển lõi, định dạng ngày giờ, nội dung onboarding dùng chung
    lib/                      # Tiện ích không phụ thuộc giao diện, ví dụ randomUuid
    styles/                   # Theme, độ rộng trường, bố cục form, bảng và tiêu đề
  assets/                     # Tài nguyên được Vite xử lý khi build
```

## Các thư mục trong một chức năng

Chỉ tạo thư mục khi có file tương ứng; không cần tạo đủ bộ cho chức năng nhỏ.

| Thư mục       | Chứa gì                                                                             |
| ------------- | ----------------------------------------------------------------------------------- |
| `pages/`      | Màn hình gắn với route; ghép các component thành trang                              |
| `components/` | Component thuộc chức năng; có thể dùng lại ở nhiều trang                            |
| `api/`        | Hàm gọi API cùng kiểu request/response                                              |
| `hooks/`      | React hook, tên bắt đầu bằng `use`                                                  |
| `providers/`  | Context/provider quản lý trạng thái của chức năng                                   |
| `model/`      | Kiểu dữ liệu, quy tắc, validation, chuyển đổi, nhãn hiển thị và hàm xử lý nghiệp vụ |
| `i18n/`       | Nội dung và từ điển Việt/Anh chỉ chức năng này dùng                                 |
| `styles/`     | CSS của chức năng                                                                   |
| `data/`       | Dữ liệu tĩnh hoặc dữ liệu sinh tự động của chức năng                                |
| `printing/`   | Riêng trade: in RFQ, báo giá, chứng từ và giao diện bản in                          |

## Tìm nhanh các phần thường sửa

| Muốn sửa                                      | File/thư mục                                                                                                                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thêm hoặc đổi URL                             | `src/app/App.tsx`, trang mới khai báo trong `lazyPages.ts`                                                                                                                                      |
| Header, điều hướng công khai                  | `src/app/layout/Layout.tsx`, `home-header.css`                                                                                                                                                  |
| Footer                                        | `src/app/layout/OverviewFooter.tsx`, `OverviewFooter.css`                                                                                                                                       |
| Trang gói dịch vụ                             | `src/features/plans/pages/PlansPage.tsx`, `styles/plans.css`                                                                                                                                    |
| Kiểm tra giấy tờ doanh nghiệp                 | `src/features/onboarding/components/BusinessDocumentCheck.tsx`                                                                                                                                  |
| Giao diện kiểm tra giấy tờ                    | `src/features/onboarding/styles/business-document-check.css`                                                                                                                                    |
| Biểu mẫu hồ sơ Buyer/Seller                   | `src/features/onboarding/pages/` và `components/`                                                                                                                                               |
| Dashboard Admin                               | `src/features/workspace/components/AdminOverviewDashboard.tsx`, `Admin*Chart.tsx`, `AdminRecentOrders.tsx`, `model/adminOverview.ts`                                                            |
| Các màn hình giao dịch                        | `src/features/trade/pages/`                                                                                                                                                                     |
| Quy tắc/validation giao dịch                  | `src/features/trade/model/`                                                                                                                                                                     |
| Incoterm, điều kiện thanh toán, thuế          | `src/features/trade/components/inputs/`                                                                                                                                                         |
| Kết nối chat và trạng thái chat               | `src/features/trade/components/SupplierChatRealtime.tsx`, `providers/SupplierChatProvider.tsx`                                                                                                  |
| Font, màu sắc, cỡ chữ chung                   | `src/shared/styles/theme.css`                                                                                                                                                                   |
| Độ rộng trường nhập                           | `src/shared/styles/form-field-widths.css`                                                                                                                                                       |
| Nội dung Việt/Anh của một chức năng           | `src/features/<chức-năng>/i18n/`                                                                                                                                                                |
| Từ điển lõi, LocaleProvider                   | `src/shared/i18n/`                                                                                                                                                                              |
| Một endpoint API được gọi ở đâu               | Tìm URL trong `src/features/*/api/`                                                                                                                                                             |
| Nhãn trạng thái, loại chứng từ, lỗi giao dịch | `src/features/trade/model/salesLabels.ts`                                                                                                                                                       |
| Form và các tab của chứng từ bán hàng         | `src/features/trade/pages/SalesPage.tsx` và `components/Sales*Tab.tsx`, `*HeaderFields.tsx`                                                                                                     |
| Thao tác, dialog và thanh công cụ chứng từ    | `src/features/trade/components/SalesDocumentToolbar.tsx`, `SalesConfirmDialog.tsx`, `SalesReasonDialog.tsx`; quy tắc trong `model/salesActions.ts`, `salesPrefill.ts`, `salesSaveValidation.ts` |
| Form RFQ                                      | `src/features/trade/components/RfqEditor.tsx`, `RfqLinesTab.tsx`, `RfqTermsTabs.tsx`, `RfqAttachmentsTab.tsx`; `model/rfqForm.ts`                                                               |
| Kiểu dữ liệu và hàm gọi API chứng từ bán hàng | `src/features/trade/api/salesApi.ts` (hàm gọi), `salesTypes.ts` (kiểu chứng từ), `salesOrderTypes.ts` (kiểu đơn hàng)                                                                           |
| Trường đầu chứng từ, nạp nháp từ RFQ/nguồn    | `src/features/trade/components/salesFieldKit.tsx`; `model/salesDraftLoaders.ts`                                                                                                                 |
| Hộp thư và khung chat nhà cung cấp            | `src/features/trade/pages/SupplierMessagesPage.tsx`, `components/SupplierChat*.tsx`, `hooks/useChatReadReceipts.ts`, `model/supplierChatView.ts`                                                |
| Xu hướng thị trường (trang chủ)               | `src/features/overview/components/MarketTrends.tsx`, `Trend*.tsx`, `model/marketTrendView.ts`                                                                                                   |
| Bước hồ sơ Buyer/Seller                       | `src/features/onboarding/components/Buyer*Step.tsx`, `Seller*Step.tsx`; validation trong `model/buyerOnboardingForm.ts`, `sellerOnboardingForm.ts`                                              |
| Xác minh L3 và hàng chờ xác minh Admin        | `src/features/onboarding/components/L3Workspace.tsx`, `L3*.tsx`, `hooks/useL3Orders.ts`, `model/l3Actions.ts`; `VerificationWorkspace.tsx`, `Verification*.tsx`                                 |
| Hồ sơ L3                                      | `src/features/onboarding/components/L3Workspace.tsx`, `L3*.tsx`; `model/l3Workspace.ts`                                                                                                         |
| Hồ sơ gian hàng của Seller                    | `src/features/suppliers/pages/SellerProfilePage.tsx`, `components/SellerProfile*.tsx`; validation trong `model/sellerProfileForm.ts`                                                            |
| Dịch tin nhắn chat                            | `src/features/trade/components/ChatMessageTranslation.tsx`, `api/assistantApi.ts`                                                                                                               |
| Thanh toán đợt đơn hàng qua ngân hàng         | `src/features/trade/components/OrderBankPaymentDialog.tsx`                                                                                                                                      |

## Quy tắc đặt file mới

1. Code chỉ phục vụ một nghiệp vụ nằm trong `features/<nghiệp-vụ>/`, kể cả khi nhiều trang sử dụng. Ví dụ `PaymentTermsInput` dùng cho RFQ và báo giá vẫn thuộc `trade`.
2. Component có thể dùng ở nhiều nghiệp vụ, không phụ thuộc API hoặc trạng thái riêng của nghiệp vụ, đặt trong `shared/components/<nhóm>/`. `shared` không import ngược từ `features` hoặc `app`.
3. Khung ứng dụng phụ thuộc đăng nhập, điều hướng và các chức năng khác đặt trong `app/layout/`. Vì vậy Footer nằm ở đây; bảng và dialog cơ bản nằm trong `shared`.
4. Trang chỉ ghép giao diện và xử lý tương tác của màn hình. Khi thêm logic nghiệp vụ cần dùng lại, đặt hàm trong `model/`; lời gọi HTTP trong `api/`; hook trong `hooks/`. Component và page không gọi `request`/`getJson`/`fetch` hay tự ghép URL `/api/v1/...`; thêm hàm có kiểu vào `api/` của chức năng sở hữu endpoint.
5. Component dùng PascalCase; hook dùng `use...`; hàm và module xử lý dùng camelCase. Tiếp tục tên CSS hiện tại để dễ đối chiếu lịch sử.
6. Import trực tiếp đến file sở hữu code. Không tạo file xuất lại chỉ để giữ đường dẫn cũ hoặc xuất toàn bộ chức năng, vì dễ tạo phụ thuộc vòng và khó biết code nằm ở đâu.
7. Giữ thứ tự nạp CSS trong `main.tsx` khi di chuyển file: nhiều style hiện tại có chủ ý ghi đè nhau. CSS nghiệp vụ được chuyển về chức năng sở hữu nhưng vẫn nạp ở vị trí cũ để giữ giao diện. Khi tách component, import file mới ở đúng vị trí của import cũ: component con kéo theo CSS của chúng, nên đổi vị trí import có thể đổi thứ tự CSS trong chunk. Đừng tách một trang con đang nằm chung module với layout thành chunk lazy riêng (ví dụ các trang con trong `*Workspace.tsx`) nếu chưa kiểm tra giao diện, vì CSS của nó sẽ nạp sau CSS của layout.
8. Các component bảng và dialog cơ bản có CSS đi cùng trong thư mục nhóm. CSS dùng chung cho các trường giao dịch nằm trong `trade/components/inputs/`; CSS còn lại của chức năng nằm trong `styles/`.
9. Mỗi file chứa một component chính. Component con dài hơn vài chục dòng tách thành file riêng cạnh nó; truyền dữ liệu qua props thay vì đọc biến của component cha.
10. Định dạng code bằng Prettier (`npm run format`); cấu hình nằm ở `.prettierrc.json`. Không chỉnh tay khoảng trắng hay xuống dòng.

## Backend và các phần ngoài frontend

Backend đã gom trong một project và chia theo chức năng; xem [bản đồ backend](../VYGO_BE/ARCHITECTURE.md):

- `VYGO_BE/VYGO_BE/Features/`: controller, DTO, model, service và mapping EF chia theo chức năng.
- `VYGO_BE/VYGO_BE/Shared/`: đăng ký DI, DbContext và migration dùng chung.
- `VYGO_BE/VYGO.Tests/`: project kiểm thử riêng, file test chia theo chức năng.
- `scripts/`: công cụ dữ liệu và các bài kiểm tra frontend/nghiệp vụ/browser hiện có.
- `VYGO_FE/tests/`: kiểm thử frontend dùng Node test runner.
- `DOC/`: tài liệu thiết kế, quyết định và kiểm chứng.

Khi sửa API, tìm `Features/<chức-năng>/Controllers/`, rồi lần theo `Contracts/`, `Services/`, `Models/` và `Persistence/` trong cùng chức năng.

## Kiểm tra sau khi di chuyển file

Tại `VYGO_FE/`:

```powershell
npm run format:check
npm run typecheck
npm run lint
npm run build
node --experimental-strip-types --test tests/certificate-register.test.mjs
```

Các kiểm thử nghiệp vụ khác hiện nằm trong `scripts/*-test.mjs` và `scripts/order-workflow-check.mjs`. Khi chuyển file, cập nhật cả import trong test, đường dẫn generator, browser harness và tài liệu; không chỉ cập nhật import của ứng dụng.

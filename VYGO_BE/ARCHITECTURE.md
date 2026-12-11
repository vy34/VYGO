# Cách tổ chức backend VYGO

Backend có **một project chạy ứng dụng**: `VYGO_BE/VYGO_BE.csproj`. Code trước đây ở `VYGO.Application`, `VYGO.Domain`, `VYGO.Infrastructure` đã được gom vào project này và chia theo chức năng. Project `VYGO.Tests` dành riêng cho kiểm thử.

Mở `VYGO_BE.sln` bằng Visual Studio. Solution có hai project: `VYGO_BE` và `VYGO.Tests`; chọn `VYGO_BE` làm Startup Project.

```text
VYGO_BE/                         # Thư mục chứa solution
  VYGO_BE.sln
  Directory.Build.props
  .editorconfig                  # Thụt lề, độ dài dòng, quy tắc using thừa
  .csharpierrc.json              # Cấu hình định dạng CSharpier (bỏ qua Migrations)
  .config/dotnet-tools.json      # Công cụ local: csharpier
  ARCHITECTURE.md
  VYGO_BE/                       # Project ứng dụng
    VYGO_BE.csproj
    Program.cs                   # Khởi tạo ứng dụng, middleware, route, health
    Features/
      Assistant/                 # Dịch tin nhắn, nội dung sản phẩm và gian hàng
      Auth/                      # Tài khoản, phiên, JWT, mật khẩu, email, CSRF
      Banking/                   # Liên kết ngân hàng (SePay Bank Hub), webhook, đối soát giao dịch
      Catalog/                   # Sản phẩm, ảnh, đánh giá, email sản phẩm
      Onboarding/                # Hồ sơ, giấy tờ, OCR, xác minh L1–L3, MFA L3
      Suppliers/                 # Nhà cung cấp, gian hàng, danh mục, dịch nội dung
      Trade/                     # Matching, RFQ, báo giá, đơn, phí, thanh toán, chat
      Workspace/                 # Điểm vào khu vực Buyer/Seller/Admin, quản trị doanh nghiệp
      SystemHealth/              # Thông tin hệ thống và kiểm tra SQL Server
    Shared/
      DependencyInjection.cs     # Đăng ký service dùng trong ứng dụng
      Persistence/
        VygoDbContext.cs         # DbContext dùng chung
        Migrations/              # Lịch sử migration và model snapshot
    Data/                        # Dữ liệu import hiện có
    Properties/                  # Launch profile Visual Studio
    appsettings*.json            # Cấu hình ở vị trí cũ
    private-documents/           # File local hiện có, được Git bỏ qua
  VYGO.Tests/                    # Project kiểm thử riêng
    Features/                    # Test chia theo chức năng tương ứng
    Shared/AuthApiFactory.cs     # Test host và database test riêng
```

## Bên trong một chức năng

| Thư mục        | Trách nhiệm                                                    |
| -------------- | -------------------------------------------------------------- |
| `Controllers/` | Nhận HTTP request, kiểm tra quyền và gọi service               |
| `Contracts/`   | DTO request/response, interface và cấu trúc trao đổi dữ liệu   |
| `Models/`      | Thực thể và trạng thái nghiệp vụ, gồm model lưu database       |
| `Services/`    | Xử lý nghiệp vụ, truy vấn, tích hợp ngoài và background worker |
| `Persistence/` | Cấu hình EF cho thực thể của chức năng                         |
| `Security/`    | Riêng Auth: bộ lọc CSRF                                        |
| `Realtime/`    | Riêng Trade: SignalR hub, kết nối và sự kiện chat              |

Chỉ tạo thư mục có code thực sự.

Mỗi file `.cs` chứa một kiểu chính (controller, service, worker, hub...). DTO, interface và exception của một chức năng đặt trong `Contracts/`, gom theo chủ đề trong file `*Contracts.cs` (ví dụ `Catalog/Contracts/ProductEmailContracts.cs`). Không khai báo record request bên trong controller hoặc service.

## Tìm code thường sửa

| Muốn sửa                                      | Bắt đầu tại                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đăng nhập, đăng ký, đặt lại mật khẩu          | `VYGO_BE/Features/Auth/Controllers/AuthController.cs`, `Services/AuthService.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Cấu hình JWT hoặc phiên                       | `VYGO_BE/Features/Auth/Services/AuthenticationSetup.cs`, `JwtSettings.cs`, `TokenIssuer.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| User, phiên và refresh token                  | `VYGO_BE/Features/Auth/Models/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Sản phẩm và đánh giá                          | `VYGO_BE/Features/Catalog/Controllers/`, `Services/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Hồ sơ nhà cung cấp/gian hàng                  | `VYGO_BE/Features/Suppliers/Controllers/`, `Services/SupplierService.cs` (partial: `SupplierDirectory.cs`, `SupplierOwnProfile.cs`, `SupplierProfileMapping.cs`)                                                                                                                                                                                                                                                                                                                                                                                                              |
| OCR và đối chiếu giấy tờ                      | `VYGO_BE/Features/Onboarding/Services/BusinessDocumentVerifier.cs`, `CertificateVerificationService.cs`, `LocalDocumentOcr.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Quy trình L3 và lưu bằng chứng                | `VYGO_BE/Features/Onboarding/Services/L3Service.cs` (partial: `L3Queries.cs`, `L3Actions.cs`, `L3OrderEvidence.cs`, `L3EvidenceFiles.cs`), `L3SecurityService.cs`, `L3EvidenceStorage.cs`                                                                                                                                                                                                                                                                                                                                                                                     |
| Hồ sơ onboarding Buyer/Seller                 | `VYGO_BE/Features/Onboarding/Services/OnboardingService.cs` (partial: `OnboardingCompletion.cs`, `OnboardingAttachments.cs`, `OnboardingReview.cs`, `OnboardingExpiry.cs`)                                                                                                                                                                                                                                                                                                                                                                                                    |
| RFQ và matching                               | `VYGO_BE/Features/Trade/Services/TradeService.cs` (partial: `TradeMembership.cs`, `TradeRfqs.cs`, `TradeRfqActions.cs`, `TradeMatching.cs`), `RfqDocumentService.cs`                                                                                                                                                                                                                                                                                                                                                                                                          |
| Báo giá, hợp đồng, đơn và thanh toán          | `VYGO_BE/Features/Trade/Services/SalesService.cs` và các file partial cùng thư mục: `SalesListQueries.cs` (danh sách), `SalesDocumentReader.cs` (chi tiết), `SalesDocumentSave.cs` (lưu), `SalesAllowedActions.cs` + `SalesDocumentActions.cs` (thao tác), `SalesTeam.cs`, `SalesFiles.cs`, đối soát/phân bổ tiền: `SalesSettlementService.cs`, `SalesSettlementBalance.cs`, `SalesSettlementAllocations.cs`, `SalesCreditAdjustments.cs`; DTO trong `Contracts/SalesContracts.cs`, `OrderOperationsContracts.cs`, `SalesSettlementContracts.cs`, `SalesRegisterContracts.cs` |
| Sản phẩm, nhập file, ảnh                      | `VYGO_BE/Features/Catalog/Services/CatalogService.cs` (partial: `CatalogProductEditing.cs`, `CatalogImport.cs`, `CatalogImages.cs`, `CatalogMapping.cs`)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Xu hướng thị trường                           | `VYGO_BE/Features/Catalog/Services/MarketTrendService.cs` (partial: `MarketTrendRankings.cs`, `MarketTrendForecasting.cs`)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Chat                                          | `VYGO_BE/Features/Trade/Services/SupplierChatService.cs`, `Realtime/SupplierChatHub.cs`, `ChatConnections.cs`, `ChatSessionFilter.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Liên kết và đồng bộ tài khoản ngân hàng       | `VYGO_BE/Features/Banking/Services/BankAccountService.cs`, `SePayBankHubClient.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Webhook ngân hàng                             | `VYGO_BE/Features/Banking/Controllers/SePayWebhooksController.cs`, `Services/BankWebhookService.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Hàng chờ đối soát giao dịch (Admin)           | `VYGO_BE/Features/Banking/Services/BankReviewService.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Tạm ngưng/khôi phục doanh nghiệp (Admin)      | `VYGO_BE/Features/Workspace/Services/AdminBusinessService.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Email bản tin sản phẩm                        | `VYGO_BE/Features/Catalog/Services/ProductDigestService.cs`, `ProductEmailRecipientService.cs`, `Contracts/ProductEmailContracts.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Nhắc hạn thanh toán và hoa hồng               | `VYGO_BE/Features/Trade/Services/SalesPaymentReminders.cs`, `PaymentScheduleReminderWorker.cs`, `CommissionCollectionWorker.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Dịch tin nhắn, nội dung sản phẩm và gian hàng | `VYGO_BE/Features/Assistant/Services/ChatTranslationService.cs`; mô hình ngôn ngữ chọn theo `Assistant:Provider`: Ollama/Qwen2.5 7B cục bộ ở `OllamaJsonClient.cs` (mặc định), Grok (xAI) ở `GrokJsonClient.cs`, Claude ở `ClaudeJsonClient.cs`, dịch miễn phí qua service OPUS-MT (`VYGO_TRANSLATION/`) ở `OpusMtTranslator.cs`, Google Translate ở `GoogleTextTranslator.cs`; bản dịch lưu bảng `MessageTranslation`                                                                                                                                                        |
| Thêm service vào DI                           | `VYGO_BE/Shared/DependencyInjection.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Thêm mapping EF                               | `VYGO_BE/Features/<chức-năng>/Persistence/`; gọi cấu hình từ `Shared/Persistence/VygoDbContext.cs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Migration                                     | `VYGO_BE/Shared/Persistence/Migrations/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Dữ liệu mẫu marketplace                       | `VYGO_BE/Features/Suppliers/Services/MarketplaceSeeder.cs` (partial: `MarketplaceSellerSeeding.cs`, `MarketplaceBuyerSeeding.cs`, `MarketplaceSeedValidation.cs`, `MarketplaceSeedModels.cs`), `MarketplaceTradeSeeder.cs` (partial: `MarketplaceTradeOrders.cs`, `MarketplaceTradeDemand.cs`, `MarketplaceTradeSupport.cs`)                                                                                                                                                                                                                                                  |

## Quy tắc thêm code

1. Chọn chức năng trước, rồi chọn loại file. Giữ controller, DTO, model, service và mapping EF của cùng nghiệp vụ trong một `Features/<tên>/`.
2. Namespace đi theo thư mục: `VYGO.Api.Features.<Tên>.<Loại>`. Code chung dùng `VYGO.Api.Shared...`.
3. Controller xử lý HTTP; service xử lý nghiệp vụ. Controller kiểm tra đầu vào, gọi service và chuyển kết quả thành status code; không inject `VygoDbContext` hay viết truy vấn EF trong controller. Hạn chế đưa lời gọi HTTP hoặc truy cập database vào model và DTO.
4. Đặt code trong `Shared` khi nó phục vụ nhiều chức năng. DbContext và đăng ký DI là điểm dùng chung; cấu hình bảng của một nghiệp vụ nằm trong `Persistence/` của nghiệp vụ đó.
5. Một lớp `partial` phải giữ cùng namespace ở mọi file. Các phần của một service lớn (`SalesService`, `TradeService`, `L3Service`, `OnboardingService`, `SupplierService`, `CatalogService`, `MarketTrendService`) nằm cùng thư mục với file gốc; file gốc giữ constructor, field và helper dùng chung, mỗi file partial gom một nhóm use case.
6. Test nằm trong `VYGO.Tests/Features/<chức-năng>/`, giữ namespace `VYGO.Tests` hiện có để dùng chung fixture. Không thêm package test vào project API.
7. Thêm migration từ project `VYGO_BE`; không tạo lại các project Application/Domain/Infrastructure chỉ để thêm file mới.
8. Định dạng code bằng CSharpier trước khi commit: `dotnet tool restore` rồi `dotnet csharpier format .` trong `VYGO_BE/`. Xóa using thừa ở các file đã sửa: `GenerateDocumentationFile=true dotnet format VYGO_BE.sln style --diagnostics IDE0005 --include <file>`.

## Chạy và kiểm tra

Chạy từ thư mục gốc repository (`E:/VYGO`):

```powershell
dotnet restore VYGO_BE/VYGO_BE.sln
dotnet build VYGO_BE/VYGO_BE.sln -c Release
dotnet test VYGO_BE/VYGO_BE.sln -c Release --no-build
dotnet run --project VYGO_BE/VYGO_BE --launch-profile http
```

Test dùng `VYGO_TEST_CONNECTION` hoặc cấu hình local để tạo database test tên ngẫu nhiên. Không dùng database ứng dụng làm database test.

Các lệnh EF chạy từ thư mục gốc repository:

```powershell
dotnet ef migrations add <TenMigration> --project VYGO_BE/VYGO_BE --startup-project VYGO_BE/VYGO_BE --output-dir Shared/Persistence/Migrations -- --environment Development
dotnet ef migrations has-pending-model-changes --project VYGO_BE/VYGO_BE --startup-project VYGO_BE/VYGO_BE -- --environment Development
dotnet ef database update --project VYGO_BE/VYGO_BE --startup-project VYGO_BE/VYGO_BE -- --environment Development
```

Assembly API vẫn là `VYGO.Api`; đường dẫn project, solution, cấu hình local, dữ liệu và tài liệu riêng tư giữ nguyên. Migration chuyển sang assembly API cùng DbContext; tên bảng, migration ID và lịch sử database không đổi. Việc gom code không yêu cầu chạy một migration mới.

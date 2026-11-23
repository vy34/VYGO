using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAutomaticBankPayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BankAuditEvent",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ResourceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankAuditEvent", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BankCompany",
                columns: table => new
                {
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompanyXid = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    LastSyncAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    TransactionsThrough = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankCompany", x => x.SellerId);
                    table.ForeignKey(
                        name: "FK_BankCompany_AspNetUsers_SellerId",
                        column: x => x.SellerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BankOutboxMessage",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PaymentRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    PublishedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankOutboxMessage", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BankWebhookInbox",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DedupKey = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    EventType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Payload = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RetryCount = table.Column<int>(type: "int", nullable: false),
                    ErrorCode = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ReceivedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    NextAttemptAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ProcessedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankWebhookInbox", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BankLinkSession",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProviderReference = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Purpose = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    BankAccountXid = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankLinkSession", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BankLinkSession_BankCompany_SellerId",
                        column: x => x.SellerId,
                        principalTable: "BankCompany",
                        principalColumn: "SellerId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SellerBankAccount",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompanyXid = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    BankAccountXid = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    BankName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    BankBin = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    AccountNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AccountHolder = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    IsDefault = table.Column<bool>(type: "bit", nullable: false),
                    VerifiedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SellerBankAccount", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SellerBankAccount_BankCompany_SellerId",
                        column: x => x.SellerId,
                        principalTable: "BankCompany",
                        principalColumn: "SellerId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BankPaymentRequest",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BankAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ScheduleRevision = table.Column<int>(type: "int", nullable: false),
                    InstallmentKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    PaymentCode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    BankAccountXid = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AccountNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AccountHolder = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    BankBin = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    BankName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ExpectedAmount = table.Column<decimal>(type: "decimal(19,0)", precision: 19, scale: 0, nullable: false),
                    PaidAmount = table.Column<decimal>(type: "decimal(19,0)", precision: 19, scale: 0, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankPaymentRequest", x => x.Id);
                    table.CheckConstraint("CK_BankPaymentRequest_Amounts", "[ExpectedAmount] > 0 AND [PaidAmount] >= 0 AND [PaidAmount] <= [ExpectedAmount]");
                    table.ForeignKey(
                        name: "FK_BankPaymentRequest_SalesDocument_OrderId",
                        column: x => x.OrderId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BankPaymentRequest_SellerBankAccount_BankAccountId",
                        column: x => x.BankAccountId,
                        principalTable: "SellerBankAccount",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BankTransaction",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Provider = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    TransactionId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    BankAccountXid = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AccountNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Direction = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,0)", precision: 19, scale: 0, nullable: false),
                    AllocatedAmount = table.Column<decimal>(type: "decimal(19,0)", precision: 19, scale: 0, nullable: false),
                    Content = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    ReviewReason = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    InboxId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PaymentRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TransactionDate = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankTransaction", x => x.Id);
                    table.CheckConstraint("CK_BankTransaction_Amounts", "[Amount] >= 0 AND [AllocatedAmount] >= 0 AND [AllocatedAmount] <= [Amount]");
                    table.ForeignKey(
                        name: "FK_BankTransaction_BankPaymentRequest_PaymentRequestId",
                        column: x => x.PaymentRequestId,
                        principalTable: "BankPaymentRequest",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BankTransaction_BankWebhookInbox_InboxId",
                        column: x => x.InboxId,
                        principalTable: "BankWebhookInbox",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BankPaymentAllocation",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PaymentRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BankTransactionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SalesPaymentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,0)", precision: 19, scale: 0, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BankPaymentAllocation", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BankPaymentAllocation_BankPaymentRequest_PaymentRequestId",
                        column: x => x.PaymentRequestId,
                        principalTable: "BankPaymentRequest",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BankPaymentAllocation_BankTransaction_BankTransactionId",
                        column: x => x.BankTransactionId,
                        principalTable: "BankTransaction",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BankPaymentAllocation_SalesDocument_SalesPaymentId",
                        column: x => x.SalesPaymentId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BankAuditEvent_ResourceId_CreatedAt",
                table: "BankAuditEvent",
                columns: new[] { "ResourceId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_BankCompany_CompanyXid",
                table: "BankCompany",
                column: "CompanyXid",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankLinkSession_ProviderReference",
                table: "BankLinkSession",
                column: "ProviderReference",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankLinkSession_SellerId",
                table: "BankLinkSession",
                column: "SellerId");

            migrationBuilder.CreateIndex(
                name: "IX_BankOutboxMessage_PublishedAt",
                table: "BankOutboxMessage",
                column: "PublishedAt");

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentAllocation_BankTransactionId",
                table: "BankPaymentAllocation",
                column: "BankTransactionId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentAllocation_PaymentRequestId",
                table: "BankPaymentAllocation",
                column: "PaymentRequestId");

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentAllocation_SalesPaymentId",
                table: "BankPaymentAllocation",
                column: "SalesPaymentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentRequest_BankAccountId",
                table: "BankPaymentRequest",
                column: "BankAccountId");

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentRequest_OrderId_ScheduleRevision_InstallmentKey",
                table: "BankPaymentRequest",
                columns: new[] { "OrderId", "ScheduleRevision", "InstallmentKey" });

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentRequest_PaymentCode",
                table: "BankPaymentRequest",
                column: "PaymentCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankTransaction_InboxId",
                table: "BankTransaction",
                column: "InboxId");

            migrationBuilder.CreateIndex(
                name: "IX_BankTransaction_PaymentRequestId",
                table: "BankTransaction",
                column: "PaymentRequestId");

            migrationBuilder.CreateIndex(
                name: "IX_BankTransaction_Provider_TransactionId",
                table: "BankTransaction",
                columns: new[] { "Provider", "TransactionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankTransaction_Status_CreatedAt",
                table: "BankTransaction",
                columns: new[] { "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_BankWebhookInbox_DedupKey",
                table: "BankWebhookInbox",
                column: "DedupKey",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BankWebhookInbox_Status_NextAttemptAt",
                table: "BankWebhookInbox",
                columns: new[] { "Status", "NextAttemptAt" });

            migrationBuilder.CreateIndex(
                name: "IX_SellerBankAccount_BankAccountXid",
                table: "SellerBankAccount",
                column: "BankAccountXid",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SellerBankAccount_SellerId",
                table: "SellerBankAccount",
                column: "SellerId",
                unique: true,
                filter: "[IsDefault] = 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BankAuditEvent");

            migrationBuilder.DropTable(
                name: "BankLinkSession");

            migrationBuilder.DropTable(
                name: "BankOutboxMessage");

            migrationBuilder.DropTable(
                name: "BankPaymentAllocation");

            migrationBuilder.DropTable(
                name: "BankTransaction");

            migrationBuilder.DropTable(
                name: "BankPaymentRequest");

            migrationBuilder.DropTable(
                name: "BankWebhookInbox");

            migrationBuilder.DropTable(
                name: "SellerBankAccount");

            migrationBuilder.DropTable(
                name: "BankCompany");
        }
    }
}

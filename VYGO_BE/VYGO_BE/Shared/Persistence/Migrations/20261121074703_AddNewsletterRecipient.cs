using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddNewsletterRecipient : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PendingRecipient",
                table: "ProductEmailSubscription",
                type: "nvarchar(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Recipient",
                table: "ProductEmailSubscription",
                type: "nvarchar(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RecipientCodeAttempts",
                table: "ProductEmailSubscription",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RecipientCodeExpiresAt",
                table: "ProductEmailSubscription",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RecipientCodeProtected",
                table: "ProductEmailSubscription",
                type: "nvarchar(2048)",
                maxLength: 2048,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RecipientCodeSentAt",
                table: "ProductEmailSubscription",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RecipientSendCount",
                table: "ProductEmailSubscription",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RecipientSendWindowAt",
                table: "ProductEmailSubscription",
                type: "datetimeoffset",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PendingRecipient",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "Recipient",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "RecipientCodeAttempts",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "RecipientCodeExpiresAt",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "RecipientCodeProtected",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "RecipientCodeSentAt",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "RecipientSendCount",
                table: "ProductEmailSubscription");

            migrationBuilder.DropColumn(
                name: "RecipientSendWindowAt",
                table: "ProductEmailSubscription");
        }
    }
}

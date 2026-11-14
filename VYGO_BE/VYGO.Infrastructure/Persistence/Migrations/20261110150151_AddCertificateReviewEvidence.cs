using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCertificateReviewEvidence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CertificateReviewsJson",
                table: "VerificationCases",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "[]");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CertificateReviewsJson",
                table: "VerificationCases");
        }
    }
}

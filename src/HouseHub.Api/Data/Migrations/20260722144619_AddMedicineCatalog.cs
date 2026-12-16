using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMedicineCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Medicines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 160, nullable: false),
                    Status = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    StrengthOrForm = table.Column<string>(type: "TEXT", maxLength: 120, nullable: true),
                    Category = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    ManufacturerExpiryDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    OpenedDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    DiscardAfterDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    PrescribedFor = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    PrescriptionDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    Dosage = table.Column<string>(type: "TEXT", maxLength: 500, nullable: true),
                    DoctorInstructions = table.Column<string>(type: "TEXT", maxLength: 4000, nullable: true),
                    StorageLocation = table.Column<string>(type: "TEXT", maxLength: 160, nullable: true),
                    Barcode = table.Column<string>(type: "TEXT", maxLength: 128, nullable: true),
                    PhotoUrl = table.Column<string>(type: "TEXT", maxLength: 260, nullable: true),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "TEXT", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Medicines", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Medicines_Name",
                table: "Medicines",
                column: "Name");

            migrationBuilder.CreateIndex(
                name: "IX_Medicines_PrescribedFor",
                table: "Medicines",
                column: "PrescribedFor");

            migrationBuilder.CreateIndex(
                name: "IX_Medicines_Status",
                table: "Medicines",
                column: "Status");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Medicines");
        }
    }
}

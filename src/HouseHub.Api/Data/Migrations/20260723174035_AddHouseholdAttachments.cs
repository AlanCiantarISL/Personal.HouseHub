using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddHouseholdAttachments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "HouseholdAttachments",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Module = table.Column<string>(type: "TEXT", maxLength: 32, nullable: false),
                    RecordId = table.Column<string>(type: "TEXT", maxLength: 128, nullable: false),
                    OriginalFileName = table.Column<string>(type: "TEXT", maxLength: 180, nullable: false),
                    StoredFileName = table.Column<string>(type: "TEXT", maxLength: 96, nullable: false),
                    ContentType = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    SizeBytes = table.Column<long>(type: "INTEGER", nullable: false),
                    UploadedAtUtc = table.Column<DateTimeOffset>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HouseholdAttachments", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdAttachments_Module_RecordId",
                table: "HouseholdAttachments",
                columns: new[] { "Module", "RecordId" });

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdAttachments_StoredFileName",
                table: "HouseholdAttachments",
                column: "StoredFileName",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HouseholdAttachments");
        }
    }
}

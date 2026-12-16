using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMedicineReason : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Reason",
                table: "Medicines",
                type: "TEXT",
                maxLength: 500,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Reason",
                table: "Medicines");
        }
    }
}

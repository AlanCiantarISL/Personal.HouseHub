using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Infrastructure;
using HouseHub.Api.Data;

#nullable disable

namespace HouseHub.Api.Data.Migrations;

[DbContext(typeof(HouseHubDbContext))]
[Migration("20260802170000_AddMedicineHidden")]
public partial class AddMedicineHidden : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "IsHidden",
            table: "Medicines",
            type: "INTEGER",
            nullable: false,
            defaultValue: false);

        migrationBuilder.CreateIndex(
            name: "IX_Medicines_IsHidden",
            table: "Medicines",
            column: "IsHidden");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: "IX_Medicines_IsHidden", table: "Medicines");
        migrationBuilder.DropColumn(name: "IsHidden", table: "Medicines");
    }
}

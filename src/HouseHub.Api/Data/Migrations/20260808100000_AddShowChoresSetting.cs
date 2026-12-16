using HouseHub.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations;

[DbContext(typeof(HouseHubDbContext))]
[Migration("20260808100000_AddShowChoresSetting")]
public partial class AddShowChoresSetting : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "ShowChores",
            table: "HouseholdSettings",
            type: "INTEGER",
            nullable: false,
            defaultValue: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "ShowChores", table: "HouseholdSettings");
    }
}

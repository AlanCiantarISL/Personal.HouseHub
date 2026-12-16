using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations;

public partial class InitialCreate : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "HouseholdSettings",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                HomeTitle = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                Locale = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                TimeZone = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                ParentSessionMinutes = table.Column<int>(type: "INTEGER", nullable: false),
                UpdatedAtUtc = table.Column<DateTimeOffset>(type: "TEXT", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_HouseholdSettings", x => x.Id));

        migrationBuilder.InsertData(
            table: "HouseholdSettings",
            columns: new[] { "Id", "HomeTitle", "Locale", "ParentSessionMinutes", "TimeZone", "UpdatedAtUtc" },
            values: new object[] { 1, "House Hub", "en-GB", 5, "Europe/Berlin", new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero) });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "HouseholdSettings");
    }
}

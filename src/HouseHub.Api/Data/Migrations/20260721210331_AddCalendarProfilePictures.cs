using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCalendarProfilePictures : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AvatarUrl",
                table: "GoogleCalendarSources",
                type: "TEXT",
                maxLength: 260,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AvatarUrl",
                table: "GoogleCalendarSources");
        }
    }
}

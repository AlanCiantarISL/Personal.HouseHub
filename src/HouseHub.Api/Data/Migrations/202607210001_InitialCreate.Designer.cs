using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HouseHub.Api.Data.Migrations;

[DbContext(typeof(HouseHubDbContext))]
[Migration("202607210001_InitialCreate")]
partial class InitialCreate
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder)
    {
#pragma warning disable 612, 618
        modelBuilder.HasAnnotation("ProductVersion", "10.0.10");

        modelBuilder.Entity("HouseHub.Api.Data.Entities.HouseholdSettings", entity =>
        {
            entity.Property<int>("Id").ValueGeneratedOnAdd().HasColumnType("INTEGER");
            entity.Property<string>("HomeTitle").IsRequired().HasMaxLength(80).HasColumnType("TEXT");
            entity.Property<string>("Locale").IsRequired().HasMaxLength(16).HasColumnType("TEXT");
            entity.Property<int>("ParentSessionMinutes").HasColumnType("INTEGER");
            entity.Property<string>("TimeZone").IsRequired().HasMaxLength(80).HasColumnType("TEXT");
            entity.Property<DateTimeOffset>("UpdatedAtUtc").HasColumnType("TEXT");
            entity.HasKey("Id");
            entity.ToTable("HouseholdSettings");
            entity.HasData(new
            {
                Id = 1,
                HomeTitle = "House Hub",
                Locale = "en-GB",
                ParentSessionMinutes = 5,
                TimeZone = "Europe/Berlin",
                UpdatedAtUtc = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero)
            });
        });
#pragma warning restore 612, 618
    }
}


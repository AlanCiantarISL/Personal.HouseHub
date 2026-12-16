using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Data;

public sealed class HouseHubDbContext(DbContextOptions<HouseHubDbContext> options) : DbContext(options)
{
    public DbSet<HouseholdSettings> HouseholdSettings => Set<HouseholdSettings>();
    public DbSet<GoogleCalendarConnection> GoogleCalendarConnections => Set<GoogleCalendarConnection>();
    public DbSet<GoogleCalendarSource> GoogleCalendarSources => Set<GoogleCalendarSource>();
    public DbSet<HouseholdDataDocument> HouseholdDataDocuments => Set<HouseholdDataDocument>();
    public DbSet<HouseholdAttachment> HouseholdAttachments => Set<HouseholdAttachment>();
    public DbSet<Medicine> Medicines => Set<Medicine>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<HouseholdSettings>(entity =>
        {
            entity.HasKey(settings => settings.Id);
            entity.Property(settings => settings.HomeTitle).HasMaxLength(80).IsRequired();
            entity.Property(settings => settings.Locale).HasMaxLength(16).IsRequired();
            entity.Property(settings => settings.TimeZone).HasMaxLength(80).IsRequired();

            entity.HasData(new HouseholdSettings
            {
                Id = 1,
                HomeTitle = "House Hub",
                Locale = "en-GB",
                TimeZone = "Europe/Berlin",
                ParentSessionMinutes = 5,
                UpdatedAtUtc = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero)
            });
        });

        modelBuilder.Entity<GoogleCalendarConnection>(entity =>
        {
            entity.HasKey(connection => connection.Id);
            entity.Property(connection => connection.EncryptedRefreshToken).IsRequired();
            entity.Property(connection => connection.AccountLabel).HasMaxLength(320);
        });

        modelBuilder.Entity<GoogleCalendarSource>(entity =>
        {
            entity.HasKey(source => source.Id);
            entity.HasIndex(source => source.CalendarId).IsUnique();
            entity.Property(source => source.CalendarId).HasMaxLength(1024).IsRequired();
            entity.Property(source => source.DisplayName).HasMaxLength(160).IsRequired();
            entity.Property(source => source.FamilyMemberName).HasMaxLength(80).IsRequired();
            entity.Property(source => source.Colour).HasMaxLength(16).IsRequired();
            entity.Property(source => source.AvatarUrl).HasMaxLength(260);
            entity.Property(source => source.AccessRole).HasMaxLength(32).IsRequired();
        });

        modelBuilder.Entity<HouseholdDataDocument>(entity =>
        {
            entity.HasKey(document => document.Key);
            entity.Property(document => document.Key).HasMaxLength(64);
            entity.Property(document => document.JsonPayload).IsRequired();
            entity.Property(document => document.Revision).IsConcurrencyToken();
        });

        modelBuilder.Entity<HouseholdAttachment>(entity =>
        {
            entity.HasKey(attachment => attachment.Id);
            entity.Property(attachment => attachment.Module).HasMaxLength(32).IsRequired();
            entity.Property(attachment => attachment.RecordId).HasMaxLength(128).IsRequired();
            entity.Property(attachment => attachment.OriginalFileName).HasMaxLength(180).IsRequired();
            entity.Property(attachment => attachment.StoredFileName).HasMaxLength(96).IsRequired();
            entity.Property(attachment => attachment.ContentType).HasMaxLength(100).IsRequired();
            entity.HasIndex(attachment => new { attachment.Module, attachment.RecordId });
            entity.HasIndex(attachment => attachment.StoredFileName).IsUnique();
        });

        modelBuilder.Entity<Medicine>(entity =>
        {
            entity.HasKey(medicine => medicine.Id);
            entity.Property(medicine => medicine.UpdatedAtUtc).IsConcurrencyToken();
            entity.Property(medicine => medicine.Name).HasMaxLength(160).IsRequired();
            entity.Property(medicine => medicine.Status)
                .HasConversion<string>()
                .HasMaxLength(16)
                .IsRequired();
            entity.HasIndex(medicine => medicine.IsHidden);
            entity.Property(medicine => medicine.StrengthOrForm).HasMaxLength(120);
            entity.Property(medicine => medicine.Category).HasMaxLength(80);
            entity.Property(medicine => medicine.PrescribedFor).HasMaxLength(80);
            entity.Property(medicine => medicine.Reason).HasMaxLength(500);
            entity.Property(medicine => medicine.Dosage).HasMaxLength(500);
            entity.Property(medicine => medicine.DoctorInstructions).HasMaxLength(4000);
            entity.Property(medicine => medicine.StorageLocation).HasMaxLength(160);
            entity.Property(medicine => medicine.Barcode).HasMaxLength(128);
            entity.Property(medicine => medicine.PhotoUrl).HasMaxLength(260);
            entity.Property(medicine => medicine.PrescriptionDocumentUrl).HasMaxLength(260);
            entity.HasIndex(medicine => medicine.Name);
            entity.HasIndex(medicine => medicine.PrescribedFor);
            entity.HasIndex(medicine => medicine.Status);
        });
    }
}

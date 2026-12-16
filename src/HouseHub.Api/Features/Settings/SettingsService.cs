using HouseHub.Api.Data;
using HouseHub.Api.Features.ParentMode;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.Settings;

public sealed record HouseholdSettingsDto(
    string HomeTitle,
    string Locale,
    string TimeZone,
    int ParentSessionMinutes,
    bool ShowChores,
    DateTimeOffset UpdatedAtUtc);

public sealed record UpdateHouseholdSettingsRequest(
    string HomeTitle,
    string Locale,
    string TimeZone,
    int ParentSessionMinutes,
    bool ShowChores);

public interface ISettingsService
{
    Task<HouseholdSettingsDto> GetAsync(CancellationToken cancellationToken);
    Task<HouseholdSettingsDto> UpdateAsync(UpdateHouseholdSettingsRequest request, CancellationToken cancellationToken);
}

public sealed class SettingsService(
    HouseHubDbContext dbContext,
    TimeProvider timeProvider,
    IOptions<ParentModeOptions> parentModeOptions) : ISettingsService
{
    public async Task<HouseholdSettingsDto> GetAsync(CancellationToken cancellationToken)
    {
        var settings = await dbContext.HouseholdSettings.SingleAsync(cancellationToken);
        return map(settings);
    }

    public async Task<HouseholdSettingsDto> UpdateAsync(
        UpdateHouseholdSettingsRequest request,
        CancellationToken cancellationToken)
    {
        var settings = await dbContext.HouseholdSettings.SingleAsync(cancellationToken);
        settings.HomeTitle = request.HomeTitle.Trim();
        settings.Locale = request.Locale.Trim();
        settings.TimeZone = request.TimeZone.Trim();
        // The session service reads server configuration. Keep this field consistent with it.
        settings.ParentSessionMinutes = Math.Clamp(parentModeOptions.Value.SessionMinutes, 1, 60);
        settings.ShowChores = request.ShowChores;
        settings.UpdatedAtUtc = timeProvider.GetUtcNow();
        await dbContext.SaveChangesAsync(cancellationToken);
        return map(settings);
    }

    private HouseholdSettingsDto map(Data.Entities.HouseholdSettings settings) => new(
        settings.HomeTitle,
        settings.Locale,
        settings.TimeZone,
        Math.Clamp(parentModeOptions.Value.SessionMinutes, 1, 60),
        settings.ShowChores,
        settings.UpdatedAtUtc);
}

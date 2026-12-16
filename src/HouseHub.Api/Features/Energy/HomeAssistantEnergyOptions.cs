namespace HouseHub.Api.Features.Energy;

public sealed class HomeAssistantEnergyOptions
{
    public const string SectionName = "HomeAssistant:Energy";

    public bool Enabled { get; set; }
    public string GridPowerEntityId { get; set; } = string.Empty;
    public string HomeLoadPowerEntityId { get; set; } = string.Empty;
    public string SolarPowerEntityId { get; set; } = string.Empty;
    public string BatteryPowerEntityId { get; set; } = string.Empty;
    public string BatteryStateOfChargeEntityId { get; set; } = string.Empty;
    public string SolarEnergyTodayEntityId { get; set; } = string.Empty;
    public string GridImportTodayEntityId { get; set; } = string.Empty;
    public string FeedInTodayEntityId { get; set; } = string.Empty;
    public string SelfUsedTodayEntityId { get; set; } = string.Empty;

    public bool IsConfigured => Enabled && getEntityIds().All(entityId =>
        !string.IsNullOrWhiteSpace(entityId));

    public IReadOnlyList<string> GetEntityIds() => getEntityIds();

    private string[] getEntityIds() =>
    [
        GridPowerEntityId,
        HomeLoadPowerEntityId,
        SolarPowerEntityId,
        BatteryPowerEntityId,
        BatteryStateOfChargeEntityId,
        SolarEnergyTodayEntityId,
        GridImportTodayEntityId,
        FeedInTodayEntityId,
        SelfUsedTodayEntityId
    ];
}

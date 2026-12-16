namespace HouseHub.Api.Configuration;

public sealed class HomeAssistantOptions
{
    public const string SectionName = "HomeAssistant";

    public string BaseUrl { get; set; } = string.Empty;
    public string AccessToken { get; set; } = string.Empty;
    public HomeAssistantVehicleOptions Vehicle { get; set; } = new();
    public HomeAssistantWeatherOptions Weather { get; set; } = new();
    public HomeAssistantHomeBatteryOptions HomeBattery { get; set; } = new();
    public HomeAssistantSolarOptions Solar { get; set; } = new();
    public HomeAssistantApplianceOptions Appliance { get; set; } = new();
    public List<HomeAssistantDeviceBatteryOptions> DeviceBatteries { get; set; } = [];
    public HomeAssistantQuickControlsOptions QuickControls { get; set; } = new();

    public bool IsConfigured =>
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri)
        && uri.Scheme is "http" or "https"
        && !string.IsNullOrWhiteSpace(AccessToken);
}

public sealed class HomeAssistantWeatherOptions
{
    public bool Enabled { get; set; }
    public string EntityId { get; set; } = string.Empty;
    public string DisplayName { get; set; } = "Home";

    public bool IsConfigured =>
        Enabled
        && EntityId.StartsWith("weather.", StringComparison.Ordinal)
        && EntityId.Length > "weather.".Length;
}

public sealed class HomeAssistantVehicleOptions
{
    public bool Enabled { get; set; }
    public string DisplayName { get; set; } = "Audi Q4";
    public string BatteryEntityId { get; set; } = string.Empty;
    public string RangeEntityId { get; set; } = string.Empty;
    public string ChargingStateEntityId { get; set; } = string.Empty;
    public string PluggedInEntityId { get; set; } = string.Empty;
    public string ClimateStateEntityId { get; set; } = string.Empty;
    public string ClimateStartScriptEntityId { get; set; } = string.Empty;
    public string ClimateStopScriptEntityId { get; set; } = string.Empty;
}

public sealed class HomeAssistantHomeBatteryOptions
{
    public bool Enabled { get; set; }
    public string DisplayName { get; set; } = "Home battery";
    public string StateOfChargeEntityId { get; set; } = string.Empty;
    public int LowAtPercent { get; set; } = 20;

    public bool IsConfigured => Enabled && !string.IsNullOrWhiteSpace(StateOfChargeEntityId);
}

public sealed class HomeAssistantSolarOptions
{
    public bool Enabled { get; set; }
    public string DisplayName { get; set; } = "Solar";
    public string PowerEntityId { get; set; } = string.Empty;

    public bool IsConfigured => Enabled && !string.IsNullOrWhiteSpace(PowerEntityId);
}

/// <summary>
/// A household appliance tracked through two Home Assistant entities: a binary sensor saying
/// whether it is running now, and the automation that starts it, whose last trigger time gives the
/// elapsed running time. Without the automation the appliance still reports running or off.
/// </summary>
public sealed class HomeAssistantApplianceOptions
{
    public bool Enabled { get; set; }
    public string DisplayName { get; set; } = "Washing";
    public string RunningEntityId { get; set; } = string.Empty;
    public string ReadyEntityId { get; set; } = string.Empty;
    public string StartAutomationEntityId { get; set; } = string.Empty;

    public bool IsConfigured => Enabled && !string.IsNullOrWhiteSpace(RunningEntityId);
}

public sealed class HomeAssistantDeviceBatteryOptions
{
    public string DisplayName { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;

    /// <summary>Drives the status bar icon. Recognised values: phone, watch, tablet, laptop.</summary>
    public string Kind { get; set; } = "device";

    public int LowAtPercent { get; set; } = 20;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(DisplayName) && !string.IsNullOrWhiteSpace(EntityId);
}

public sealed class HomeAssistantQuickControlsOptions
{
    public List<HomeAssistantQuickControlOptions> Climate { get; set; } = [];
    public List<HomeAssistantQuickControlOptions> Vacuums { get; set; } = [];

    public bool IsConfigured => Climate.Any(control => control.IsConfigured)
        || Vacuums.Any(control => control.IsConfigured);
}

public sealed class HomeAssistantQuickControlOptions
{
    public string Id { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string BatteryEntityId { get; set; } = string.Empty;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(Id)
        && !string.IsNullOrWhiteSpace(DisplayName)
        && !string.IsNullOrWhiteSpace(EntityId);
}

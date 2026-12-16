using HouseHub.Api.Features.Dashboard;

namespace HouseHub.Api.Features.StatusBar;

/// <summary>
/// The ambient household readings shown in the shell status bar on every page. It deliberately
/// carries no calendar or inventory detail so that every page can poll it cheaply.
/// </summary>
public sealed record StatusBarSnapshot(
    ApplianceStatus Appliance,
    WeatherSummary Weather,
    BatteryStatus HomeBattery,
    BatteryStatus AudiBattery,
    SolarStatus Solar,
    DeviceBatteryGroup Devices);

/// <summary>
/// Whether a tracked appliance is running, and when the current run started. <see cref="StartedAt"/>
/// comes from the start automation's last trigger and is only meaningful while
/// <see cref="IsRunning"/> is true; it is null when the appliance is off.
/// </summary>
public sealed record ApplianceStatus(
    IntegrationState State,
    string? Message,
    string DisplayName,
    bool IsRunning,
    bool IsReady,
    DateTimeOffset? StartedAt);

/// <summary>
/// Instantaneous solar generation. <see cref="Watts"/> is normalised from whatever unit Home
/// Assistant reports so the client never has to guess between W and kW.
/// </summary>
public sealed record SolarStatus(
    IntegrationState State,
    string? Message,
    string DisplayName,
    double? Watts,
    DateTimeOffset? LastUpdatedAt);

public sealed record BatteryStatus(
    IntegrationState State,
    string? Message,
    string DisplayName,
    int? Percentage,
    bool IsLow,
    DateTimeOffset? LastUpdatedAt);

/// <summary>
/// Device batteries collapse into a single status bar chip. <see cref="LowestPercentage"/> is what
/// the collapsed chip shows, so a flat phone is visible without listing every healthy device.
/// </summary>
public sealed record DeviceBatteryGroup(
    IntegrationState State,
    string? Message,
    IReadOnlyList<DeviceBattery> Devices,
    int? LowestPercentage,
    int LowCount);

public sealed record DeviceBattery(
    string Id,
    string DisplayName,
    string Kind,
    int? Percentage,
    bool IsLow,
    DateTimeOffset? LastUpdatedAt);

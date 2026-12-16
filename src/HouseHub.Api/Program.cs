using HouseHub.Api.Configuration;
using HouseHub.Api.Data;
using HouseHub.Api.Endpoints;
using HouseHub.Api.Features.Calendar;
using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.Energy;
using HouseHub.Api.Features.GoogleCalendar;
using HouseHub.Api.Features.HomeAssistant;
using HouseHub.Api.Features.HouseholdData;
using HouseHub.Api.Features.HouseholdSync;
using HouseHub.Api.Features.InventoryBarcodes;
using HouseHub.Api.Features.Medicine;
using HouseHub.Api.Features.ParentMode;
using HouseHub.Api.Features.Search;
using HouseHub.Api.Features.StatusBar;
using HouseHub.Api.Features.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.FileProviders;
using System.Text.Json.Serialization;

var builder = WebApplication.CreateBuilder(args);

builder.Configuration.AddJsonFile(
    "appsettings.Local.json",
    optional: true,
    reloadOnChange: true);
if (builder.Environment.IsDevelopment())
{
    HouseHubDotEnvConfiguration.AddDevelopmentFile(
        builder.Configuration,
        builder.Environment.ContentRootPath);
}
// Preserve the standard .NET deployment precedence after optional local files.
// Real process/container environment variables and command-line values must win.
builder.Configuration.AddEnvironmentVariables();
builder.Configuration.AddCommandLine(args);

var connectionString = builder.Configuration.GetConnectionString("HouseHub")
    ?? throw new InvalidOperationException("The HouseHub database connection string is missing.");
var sqliteConnection = new SqliteConnectionStringBuilder(connectionString);
var databasePath = Path.IsPathRooted(sqliteConnection.DataSource)
    ? sqliteConnection.DataSource
    : Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, sqliteConnection.DataSource));
var dataDirectory = Path.GetDirectoryName(databasePath)
    ?? throw new InvalidOperationException("The HouseHub database path has no parent directory.");
var uploadsPath = Path.Combine(dataDirectory, "uploads");
var medicinePhotoPath = Path.Combine(uploadsPath, "medicines");
var barcodeProductPhotoPath = Path.Combine(uploadsPath, "barcodes");
Directory.CreateDirectory(dataDirectory);
Directory.CreateDirectory(medicinePhotoPath);
Directory.CreateDirectory(barcodeProductPhotoPath);
var dataProtectionKeysPath = builder.Configuration["DataProtection:KeysPath"]
    ?? Path.Combine(dataDirectory, "keys");
Directory.CreateDirectory(dataProtectionKeysPath);

builder.Services.Configure<ParentModeOptions>(builder.Configuration.GetSection(ParentModeOptions.SectionName));
builder.Services.Configure<GoogleCalendarOptions>(builder.Configuration.GetSection(GoogleCalendarOptions.SectionName));
builder.Services.Configure<HomeAssistantOptions>(builder.Configuration.GetSection(HomeAssistantOptions.SectionName));
builder.Services.Configure<BarcodeLookupOptions>(builder.Configuration.GetSection(BarcodeLookupOptions.SectionName));
builder.Services.AddEnergyFeature(builder.Configuration);
builder.Services.AddInventoryBarcodeFeature(
    new BarcodeProductImageStorageOptions(barcodeProductPhotoPath));
builder.Services.AddDataProtection()
    .SetApplicationName("HouseHub")
    .PersistKeysToFileSystem(new DirectoryInfo(dataProtectionKeysPath));
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient("GoogleCalendar", client =>
{
    client.Timeout = TimeSpan.FromSeconds(20);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("HouseHub/0.1");
});
builder.Services.AddHttpClient<IHomeAssistantClient, HomeAssistantClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("HouseHub/0.1");
});
builder.Services.AddHttpClient<IHomeAssistantWeatherClient, HomeAssistantWeatherClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("HouseHub/0.1");
});
builder.Logging.AddFilter("System.Net.Http.HttpClient.GoogleCalendar", LogLevel.Warning);
builder.Logging.AddFilter("System.Net.Http.HttpClient.IHomeAssistantClient", LogLevel.Warning);
builder.Logging.AddFilter("System.Net.Http.HttpClient.IHomeAssistantWeatherClient", LogLevel.Warning);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IParentModeService, ParentModeService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<ICalendarDayService, CalendarDayService>();
builder.Services.AddScoped<ICalendarRangeService, CalendarRangeService>();
builder.Services.AddScoped<CalendarSummaryProvider>();
builder.Services.AddScoped<ICalendarSummaryProvider>(provider =>
    provider.GetRequiredService<CalendarSummaryProvider>());
builder.Services.AddScoped<ICalendarRangeSummaryProvider>(provider =>
    provider.GetRequiredService<CalendarSummaryProvider>());
builder.Services.AddScoped<IFamilySummaryProvider, FamilySummaryProvider>();
builder.Services.AddScoped<IWeatherSummaryProvider, WeatherSummaryProvider>();
builder.Services.AddScoped<HomeAssistantVehicleService>();
builder.Services.AddScoped<IHomeAssistantVehicleService>(provider =>
    provider.GetRequiredService<HomeAssistantVehicleService>());
builder.Services.AddScoped<IVehicleSummaryProvider>(provider =>
    provider.GetRequiredService<HomeAssistantVehicleService>());
builder.Services.AddScoped<IHomeAssistantQuickControlsService, HomeAssistantQuickControlsService>();
builder.Services.AddScoped<IStatusBarService, StatusBarService>();
builder.Services.AddScoped<IKitchenCheckProvider, KitchenCheckProvider>();
builder.Services.AddScoped<IAttentionFeedService, AttentionFeedService>();
builder.Services.AddScoped<IGoogleCalendarService, GoogleCalendarService>();
builder.Services.AddScoped<IGlobalSearchService, GlobalSearchService>();
builder.Services.AddScoped<ISearchProvider, ModuleSearchProvider>();
// Medicine search stays inside the unlocked cabinet, never in the shared search cache.
builder.Services.AddScoped<ISearchProvider, SharedHouseholdSearchProvider>();
builder.Services.AddScoped<ISettingsService, SettingsService>();
builder.Services.AddScoped<IMedicineService, MedicineService>();
builder.Services.AddScoped<IHouseholdDataService, HouseholdDataService>();
builder.Services.AddSingleton(new MedicinePhotoStorageOptions(medicinePhotoPath));
builder.Services.AddSingleton<HouseholdChangeFeed>();
builder.Services.AddDbContext<HouseHubDbContext>((services, options) =>
    options.UseSqlite(connectionString).AddInterceptors(
        new HouseholdChangeInterceptor(services.GetRequiredService<HouseholdChangeFeed>())));
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false)));
builder.Services.AddCors(options => options.AddPolicy("development", policy =>
    policy.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseCors("development");
}

using (var scope = app.Services.CreateScope())
{
    var dbContext = scope.ServiceProvider.GetRequiredService<HouseHubDbContext>();
    await dbContext.Database.MigrateAsync();
}

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(barcodeProductPhotoPath),
    RequestPath = "/uploads/barcodes"
});
app.MapMedicineFiles();
app.MapGet("/api/household-sync", (HouseholdChangeFeed feed, HttpResponse response) =>
{
    response.Headers.CacheControl = "no-store";
    return feed.Snapshot();
});
app.MapHouseHubApi();
app.MapEnergyEndpoints();
app.MapInventoryBarcodeEndpoints();
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program;

using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Dashboard;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.HomeAssistant;

public interface IHomeAssistantWeatherClient
{
    Task<WeatherSummary> GetCurrentAsync(CancellationToken cancellationToken);
}

public sealed class HomeAssistantWeatherClient(
    HttpClient httpClient,
    IOptions<HomeAssistantOptions> options) : IHomeAssistantWeatherClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task<WeatherSummary> GetCurrentAsync(CancellationToken cancellationToken)
    {
        var settings = options.Value;
        var weather = settings.Weather;
        if (!settings.IsConfigured || !weather.IsConfigured)
        {
            return unavailable(
                IntegrationState.NotConfigured,
                "Configure a Home Assistant weather entity to show live conditions.");
        }

        try
        {
            var currentTask = getCurrentAsync(settings, weather, cancellationToken);
            var forecastTask = getForecastAsync(settings, weather, cancellationToken);
            await Task.WhenAll(currentTask, forecastTask);

            var current = await currentTask;
            var forecast = await forecastTask;
            var firstForecast = forecast.FirstOrDefault();

            return new WeatherSummary(
                IntegrationState.Connected,
                null,
                true,
                round(current.Attributes?.Temperature),
                formatCondition(current.State),
                firstForecast?.HighC,
                firstForecast?.LowC,
                firstForecast?.RainChancePercent,
                string.IsNullOrWhiteSpace(weather.DisplayName)
                    ? current.Attributes?.FriendlyName ?? "Home"
                    : weather.DisplayName.Trim(),
                forecast);
        }
        catch (HomeAssistantIntegrationException exception)
        {
            return unavailable(IntegrationState.Unavailable, exception.Message);
        }
    }

    private async Task<WeatherStateResponse> getCurrentAsync(
        HomeAssistantOptions settings,
        HomeAssistantWeatherOptions weather,
        CancellationToken cancellationToken)
    {
        using var request = createRequest(
            HttpMethod.Get,
            settings,
            $"api/states/{Uri.EscapeDataString(weather.EntityId)}");
        using var response = await sendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HomeAssistantIntegrationException(
                "Home Assistant could not provide the configured weather entity.");
        }

        try
        {
            return await response.Content.ReadFromJsonAsync<WeatherStateResponse>(
                JsonOptions,
                cancellationToken)
                ?? throw new HomeAssistantIntegrationException(
                    "Home Assistant returned an empty weather state.");
        }
        catch (JsonException)
        {
            throw new HomeAssistantIntegrationException(
                "Home Assistant returned unreadable weather conditions.");
        }
    }

    private async Task<IReadOnlyList<WeatherForecastDaySummary>> getForecastAsync(
        HomeAssistantOptions settings,
        HomeAssistantWeatherOptions weather,
        CancellationToken cancellationToken)
    {
        using var request = createRequest(
            HttpMethod.Post,
            settings,
            "api/services/weather/get_forecasts?return_response");
        request.Content = JsonContent.Create(new
        {
            entity_id = weather.EntityId,
            type = "daily"
        });

        using var response = await sendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HomeAssistantIntegrationException(
                "Home Assistant could not provide the daily weather forecast.");
        }

        ForecastActionResponse? result;
        try
        {
            result = await response.Content.ReadFromJsonAsync<ForecastActionResponse>(
                JsonOptions,
                cancellationToken);
        }
        catch (JsonException)
        {
            throw new HomeAssistantIntegrationException(
                "Home Assistant returned an unreadable weather forecast.");
        }

        if (result?.ServiceResponse is null
            || !result.ServiceResponse.TryGetValue(weather.EntityId, out var entityForecast))
        {
            throw new HomeAssistantIntegrationException(
                "The configured weather entity did not return a daily forecast.");
        }

        return entityForecast.Forecast
            .Where(day => day.DateTime is not null && day.Temperature is not null)
            .Take(7)
            .Select(day =>
            {
                var high = round(day.Temperature) ?? 0;
                var low = round(day.LowTemperature) ?? high;
                return new WeatherForecastDaySummary(
                    DateOnly.FromDateTime(day.DateTime!.Value.LocalDateTime),
                    formatCondition(day.Condition),
                    high,
                    low,
                    clampPercentage(day.PrecipitationProbability));
            })
            .ToArray();
    }

    private async Task<HttpResponseMessage> sendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        try
        {
            return await httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new HomeAssistantIntegrationException(
                "Home Assistant weather did not respond in time.");
        }
        catch (HttpRequestException)
        {
            throw new HomeAssistantIntegrationException(
                "House Hub could not reach Home Assistant for weather.");
        }
    }

    private static HttpRequestMessage createRequest(
        HttpMethod method,
        HomeAssistantOptions settings,
        string relativePath)
    {
        var baseUri = new Uri($"{settings.BaseUrl.TrimEnd('/')}/", UriKind.Absolute);
        var request = new HttpRequestMessage(method, new Uri(baseUri, relativePath));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.AccessToken);
        return request;
    }

    private static int? round(double? value) =>
        value is null
            ? null
            : (int)Math.Round(value.Value, MidpointRounding.AwayFromZero);

    private static int? clampPercentage(double? value) =>
        value is null
            ? null
            : Math.Clamp((int)Math.Round(value.Value, MidpointRounding.AwayFromZero), 0, 100);

    private static string formatCondition(string? condition) =>
        condition?.Trim().ToLowerInvariant() switch
        {
            "clear-night" => "Clear",
            "cloudy" => "Cloudy",
            "exceptional" => "Unusual weather",
            "fog" => "Foggy",
            "hail" => "Hail",
            "lightning" => "Lightning",
            "lightning-rainy" => "Thunderstorms",
            "partlycloudy" => "Partly cloudy",
            "pouring" => "Heavy rain",
            "rainy" => "Rain",
            "snowy" => "Snow",
            "snowy-rainy" => "Sleet",
            "sunny" => "Sunny",
            "windy" => "Windy",
            "windy-variant" => "Windy",
            _ => "Weather"
        };

    private static WeatherSummary unavailable(IntegrationState state, string message) =>
        new(state, message, false, null, null, null, null, null, null, []);

    private sealed class WeatherStateResponse
    {
        public string State { get; init; } = string.Empty;
        public WeatherStateAttributes? Attributes { get; init; }
    }

    private sealed class WeatherStateAttributes
    {
        public double? Temperature { get; init; }

        [JsonPropertyName("friendly_name")]
        public string? FriendlyName { get; init; }
    }

    private sealed class ForecastActionResponse
    {
        [JsonPropertyName("service_response")]
        public Dictionary<string, EntityForecastResponse>? ServiceResponse { get; init; }
    }

    private sealed class EntityForecastResponse
    {
        public List<ForecastDayResponse> Forecast { get; init; } = [];
    }

    private sealed class ForecastDayResponse
    {
        [JsonPropertyName("datetime")]
        public DateTimeOffset? DateTime { get; init; }

        public string? Condition { get; init; }
        public double? Temperature { get; init; }

        [JsonPropertyName("templow")]
        public double? LowTemperature { get; init; }

        [JsonPropertyName("precipitation_probability")]
        public double? PrecipitationProbability { get; init; }
    }
}

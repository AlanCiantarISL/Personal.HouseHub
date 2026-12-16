using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Calendar;
using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.GoogleCalendar;
using HouseHub.Api.Features.HomeAssistant;
using HouseHub.Api.Features.HouseholdData;
using HouseHub.Api.Features.HouseholdAttachments;
using HouseHub.Api.Features.Medicine;
using HouseHub.Api.Features.ParentMode;
using HouseHub.Api.Features.Search;
using HouseHub.Api.Features.Settings;
using HouseHub.Api.Features.StatusBar;

namespace HouseHub.Api.Endpoints;

public static class ApiEndpoints
{
    private const string ParentModeHeader = "X-Parent-Mode";

    public static IEndpointRouteBuilder MapHouseHubApi(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api");

        api.MapGet("/health", () => Results.Ok(new { status = "healthy", timestamp = DateTimeOffset.UtcNow }));
        api.MapMedicineEndpoints();
        api.MapHouseholdAttachmentEndpoints();

        api.MapGet("/dashboard/today", async (
            IDashboardService dashboard,
            CancellationToken cancellationToken) =>
            Results.Ok(await dashboard.GetTodayAsync(cancellationToken)));

        api.MapGet("/status-bar", async (
            IStatusBarService statusBar,
            CancellationToken cancellationToken) =>
            Results.Ok(await statusBar.GetAsync(cancellationToken)));

        api.MapGet("/calendar/day", async (
            DateOnly date,
            ICalendarDayService calendar,
            CancellationToken cancellationToken) =>
            Results.Ok(await calendar.GetAsync(date, cancellationToken)));

        api.MapGet("/calendar/range", async (
            DateOnly start,
            DateOnly end,
            ICalendarRangeService calendar,
            CancellationToken cancellationToken) =>
        {
            try
            {
                return Results.Ok(await calendar.GetAsync(start, end, cancellationToken));
            }
            catch (CalendarRangeValidationException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.Message]
                });
            }
        });

        api.MapPost("/calendar/events", async (
            CreateGoogleCalendarEventRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IGoogleCalendarService googleCalendar,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            try
            {
                return Results.Ok(await googleCalendar.CreateEventAsync(command, cancellationToken));
            }
            catch (GoogleCalendarValidationException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["event"] = [exception.Message]
                });
            }
            catch (GoogleCalendarIntegrationException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status409Conflict);
            }
        });

        api.MapGet("/search", async (
            string? q,
            IGlobalSearchService search,
            CancellationToken cancellationToken) =>
            Results.Ok(await search.SearchAsync(q ?? string.Empty, cancellationToken)));

        api.MapGet("/household-data/{key}", async (
            string key,
            IHouseholdDataService householdData,
            CancellationToken cancellationToken) =>
        {
            try
            {
                var document = await householdData.GetAsync(key, cancellationToken);
                return document is null
                    ? Results.Problem(
                        $"Household data '{key}' has not been saved yet.",
                        statusCode: StatusCodes.Status404NotFound)
                    : Results.Ok(document);
            }
            catch (HouseholdDataValidationException exception)
            {
                return Results.ValidationProblem(
                    exception.Errors.ToDictionary(error => error.Key, error => error.Value));
            }
        });

        api.MapPut("/household-data/{key}", async (
            string key,
            SaveHouseholdDataDocumentRequest command,
            IHouseholdDataService householdData,
            CancellationToken cancellationToken) =>
        {
            try
            {
                return Results.Ok(await householdData.SaveAsync(key, command, cancellationToken));
            }
            catch (HouseholdDataValidationException exception)
            {
                return Results.ValidationProblem(
                    exception.Errors.ToDictionary(error => error.Key, error => error.Value));
            }
            catch (HouseholdDataTooLargeException exception)
            {
                return Results.Problem(
                    exception.Message,
                    statusCode: StatusCodes.Status413PayloadTooLarge);
            }
            catch (HouseholdDataConflictException exception)
            {
                return Results.Problem(
                    exception.Message,
                    statusCode: StatusCodes.Status409Conflict,
                    extensions: new Dictionary<string, object?>
                    {
                        ["currentRevision"] = exception.CurrentRevision
                    });
            }
        });

        api.MapPost("/parent-mode/unlock", (
            UnlockParentModeRequest request,
            IParentModeService parentMode) =>
        {
            var session = parentMode.Unlock(request.Pin);
            return session is null
                ? Results.Problem("The PIN was not recognised.", statusCode: StatusCodes.Status401Unauthorized)
                : Results.Ok(session);
        });

        api.MapPost("/parent-mode/lock", (
            HttpRequest request,
            IParentModeService parentMode) =>
        {
            var token = getParentModeToken(request);
            if (token is not null)
            {
                parentMode.Lock(token);
            }

            return Results.NoContent();
        });

        api.MapGet("/settings", async (
            ISettingsService settings,
            CancellationToken cancellationToken) =>
            Results.Ok(await settings.GetAsync(cancellationToken)));

        api.MapPut("/settings", async (
            UpdateHouseholdSettingsRequest update,
            HttpRequest request,
            IParentModeService parentMode,
            ISettingsService settings,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            if (string.IsNullOrWhiteSpace(update.HomeTitle)
                || string.IsNullOrWhiteSpace(update.Locale)
                || string.IsNullOrWhiteSpace(update.TimeZone))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["settings"] = ["Title, locale, and time zone are required."]
                });
            }

            return Results.Ok(await settings.UpdateAsync(update, cancellationToken));
        });

        api.MapGet("/integrations/google-calendar/status", async (
            IGoogleCalendarService googleCalendar,
            CancellationToken cancellationToken) =>
            Results.Ok(await googleCalendar.GetStatusAsync(cancellationToken)));

        api.MapPost("/integrations/google-calendar/authorize", (
            HttpRequest request,
            IParentModeService parentMode,
            IGoogleCalendarService googleCalendar) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            try
            {
                return Results.Ok(new { authorizationUrl = googleCalendar.CreateAuthorizationUrl() });
            }
            catch (GoogleCalendarIntegrationException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status409Conflict);
            }
        });

        api.MapGet("/integrations/google-calendar/callback", async (
            string? code,
            string? state,
            string? error,
            IGoogleCalendarService googleCalendar,
            CancellationToken cancellationToken) =>
        {
            if (!string.IsNullOrWhiteSpace(error))
            {
                return Results.Redirect(googleCalendar.GetSettingsRedirectUrl(false, "Google Calendar access was not granted."));
            }

            if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(state))
            {
                return Results.Redirect(googleCalendar.GetSettingsRedirectUrl(false, "Google returned an incomplete connection response."));
            }

            try
            {
                await googleCalendar.CompleteAuthorizationAsync(code, state, cancellationToken);
                return Results.Redirect(googleCalendar.GetSettingsRedirectUrl(true));
            }
            catch (GoogleCalendarIntegrationException exception)
            {
                return Results.Redirect(googleCalendar.GetSettingsRedirectUrl(false, exception.Message));
            }
        });

        api.MapPut("/integrations/google-calendar/calendars", async (
            UpdateGoogleCalendarSourcesRequest update,
            HttpRequest request,
            IParentModeService parentMode,
            IGoogleCalendarService googleCalendar,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            try
            {
                await googleCalendar.UpdateSourcesAsync(update, cancellationToken);
                return Results.Ok(await googleCalendar.GetStatusAsync(cancellationToken));
            }
            catch (GoogleCalendarValidationException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["calendars"] = [exception.Message] });
            }
        });

        api.MapDelete("/integrations/google-calendar", async (
            HttpRequest request,
            IParentModeService parentMode,
            IGoogleCalendarService googleCalendar,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            await googleCalendar.DisconnectAsync(cancellationToken);
            return Results.NoContent();
        });

        api.MapGet("/integrations/home-assistant/quick-controls", async (
            IHomeAssistantQuickControlsService quickControls,
            CancellationToken cancellationToken) =>
            Results.Ok(await quickControls.GetAsync(cancellationToken)));

        api.MapPost("/integrations/home-assistant/quick-controls/{controlId}", async (
            string controlId,
            SetHomeAssistantQuickControlRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IHomeAssistantQuickControlsService quickControls,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            try
            {
                await quickControls.SetAsync(controlId, command.Enabled, cancellationToken);
                return Results.Accepted(value: new { ControlId = controlId, command.Enabled });
            }
            catch (HomeAssistantQuickControlNotFoundException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status404NotFound);
            }
            catch (HomeAssistantNotConfiguredException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status409Conflict);
            }
            catch (HomeAssistantIntegrationException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        });

        api.MapPost("/integrations/home-assistant/vehicle/climate", async (
            SetVehicleClimateRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IHomeAssistantVehicleService vehicle,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
            }

            try
            {
                await vehicle.SetClimateAsync(command.Enabled, cancellationToken);
                return Results.Accepted(value: new { command.Enabled });
            }
            catch (HomeAssistantNotConfiguredException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status409Conflict);
            }
            catch (HomeAssistantIntegrationException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        });

        return endpoints;
    }

    private static bool hasParentMode(HttpRequest request, IParentModeService parentMode)
    {
        var token = getParentModeToken(request);
        return token is not null && parentMode.ValidateAndTouch(token) is not null;
    }

    private static string? getParentModeToken(HttpRequest request) =>
        request.Headers.TryGetValue(ParentModeHeader, out var token) && token.Count == 1
            ? token.ToString()
            : null;

}

public sealed record UnlockParentModeRequest(string Pin);
public sealed record SetVehicleClimateRequest(bool Enabled);
public sealed record SetHomeAssistantQuickControlRequest(bool Enabled);

using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using HouseHub.Api.Configuration;
using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.GoogleCalendar;

public sealed record GoogleCalendarStatus(
    bool CredentialsConfigured,
    bool Connected,
    string? AccountLabel,
    string? Message,
    DateTimeOffset? LastSuccessfulSyncAtUtc,
    IReadOnlyList<GoogleCalendarSourceSummary> Calendars);

public sealed record GoogleCalendarSourceSummary(
    int Id,
    string DisplayName,
    string FamilyMemberName,
    string Colour,
    string? AvatarUrl,
    string AccessRole,
    bool IsPrimary,
    bool Enabled);

public sealed record UpdateGoogleCalendarSourcesRequest(IReadOnlyList<UpdateGoogleCalendarSource> Calendars);

public sealed record UpdateGoogleCalendarSource(
    int Id,
    string FamilyMemberName,
    string Colour,
    string? AvatarUrl,
    bool Enabled);

public sealed record CreateGoogleCalendarEventRequest(
    int CalendarSourceId,
    string Title,
    DateOnly Date,
    TimeOnly? Time,
    int DurationMinutes,
    bool IsAllDay,
    string? Description,
    string? Location);

public sealed record CreatedGoogleCalendarEvent(
    string Id,
    string Title,
    string CalendarName,
    DateTimeOffset CreatedAtUtc);

public sealed record GoogleCalendarDay(
    IReadOnlyList<GoogleCalendarEvent> Events,
    int AdditionalEventCount,
    DateTimeOffset LastSyncedAt);

public sealed record GoogleCalendarRange(
    DateOnly StartDateInclusive,
    DateOnly EndDateExclusive,
    IReadOnlyList<GoogleCalendarEvent> Events,
    DateTimeOffset LastSyncedAt);

public sealed record GoogleCalendarEvent(
    string Id,
    string Title,
    string FamilyMemberName,
    string Colour,
    DateTimeOffset StartsAt,
    DateTimeOffset? EndsAt,
    bool IsAllDay,
    string? Location,
    string? Description);

public interface IGoogleCalendarService
{
    Task<GoogleCalendarStatus> GetStatusAsync(CancellationToken cancellationToken);
    string CreateAuthorizationUrl();
    Task CompleteAuthorizationAsync(string code, string state, CancellationToken cancellationToken);
    Task UpdateSourcesAsync(UpdateGoogleCalendarSourcesRequest update, CancellationToken cancellationToken);
    Task DisconnectAsync(CancellationToken cancellationToken);
    Task<IReadOnlyList<GoogleCalendarSourceSummary>> GetEnabledSourcesAsync(CancellationToken cancellationToken);
    Task<GoogleCalendarDay> GetDayAsync(DateOnly date, CancellationToken cancellationToken);
    Task<GoogleCalendarRange> GetRangeAsync(
        DateOnly startDateInclusive,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken);
    Task<CreatedGoogleCalendarEvent> CreateEventAsync(
        CreateGoogleCalendarEventRequest request,
        CancellationToken cancellationToken);
    string GetSettingsRedirectUrl(bool connected, string? error = null);
}

public sealed class GoogleCalendarService(
    HouseHubDbContext dbContext,
    IHttpClientFactory httpClientFactory,
    IDataProtectionProvider dataProtectionProvider,
    IMemoryCache memoryCache,
    IOptions<GoogleCalendarOptions> options,
    TimeProvider timeProvider) : IGoogleCalendarService
{
    private const int DashboardPreviewEventsPerFamilyMember = 3;
    private const string CalendarScopes = "https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events";
    private const string AccessTokenCacheKey = "househub.google-calendar.access-token";
    private const string StatePayload = "househub-google-calendar-connect";
    private static readonly Regex HexColour = new("^#[0-9a-fA-F]{6}$", RegexOptions.Compiled);
    private static readonly HashSet<string> AllowedAvatarUrls =
    [
        "/demo/family/alan.png",
        "/demo/family/chloe.png",
        "/demo/family/jamie.png",
        "/demo/family/yanica.png"
    ];
    private readonly IDataProtector tokenProtector = dataProtectionProvider.CreateProtector("HouseHub.GoogleCalendar.RefreshToken.v1");
    private readonly ITimeLimitedDataProtector stateProtector = dataProtectionProvider
        .CreateProtector("HouseHub.GoogleCalendar.OAuthState.v1")
        .ToTimeLimitedDataProtector();

    public async Task<GoogleCalendarStatus> GetStatusAsync(CancellationToken cancellationToken)
    {
        var connection = await dbContext.GoogleCalendarConnections.AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        var sources = await dbContext.GoogleCalendarSources
            .AsNoTracking()
            .OrderByDescending(source => source.IsPrimary)
            .ThenBy(source => source.DisplayName)
            .Select(source => new GoogleCalendarSourceSummary(
                source.Id,
                source.DisplayName,
                source.FamilyMemberName,
                source.Colour,
                source.AvatarUrl,
                source.AccessRole,
                source.IsPrimary,
                source.Enabled))
            .ToArrayAsync(cancellationToken);

        var configured = options.Value.IsConfigured;
        var message = !configured
            ? "Add the Google OAuth client details to this House Hub installation."
            : connection is null
                ? "Ready to connect a Google account for family calendar viewing and event creation."
                : sources.Length == 0
                    ? "Connected, but no readable calendars were returned."
                    : null;

        return new GoogleCalendarStatus(
            configured,
            connection is not null,
            connection?.AccountLabel,
            message,
            connection?.LastSuccessfulSyncAtUtc,
            sources);
    }

    public string CreateAuthorizationUrl()
    {
        ensureCredentialsConfigured();
        var state = stateProtector.Protect(StatePayload, TimeSpan.FromMinutes(10));

        return QueryHelpers.AddQueryString("https://accounts.google.com/o/oauth2/v2/auth", new Dictionary<string, string?>
        {
            ["client_id"] = options.Value.ClientId,
            ["redirect_uri"] = options.Value.RedirectUri,
            ["response_type"] = "code",
            ["scope"] = CalendarScopes,
            ["access_type"] = "offline",
            ["include_granted_scopes"] = "true",
            ["prompt"] = "consent",
            ["state"] = state
        });
    }

    public async Task CompleteAuthorizationAsync(string code, string state, CancellationToken cancellationToken)
    {
        ensureCredentialsConfigured();
        validateState(state);

        var token = await exchangeAuthorizationCodeAsync(code, cancellationToken);
        if (string.IsNullOrWhiteSpace(token.RefreshToken))
        {
            throw new GoogleCalendarIntegrationException("Google did not return an offline refresh token. Reconnect and grant Calendar access.");
        }

        var now = timeProvider.GetUtcNow();
        var connection = await dbContext.GoogleCalendarConnections.SingleOrDefaultAsync(cancellationToken);
        if (connection is null)
        {
            connection = new GoogleCalendarConnection { Id = 1, ConnectedAtUtc = now };
            dbContext.GoogleCalendarConnections.Add(connection);
        }

        connection.EncryptedRefreshToken = tokenProtector.Protect(token.RefreshToken);
        connection.UpdatedAtUtc = now;
        await dbContext.SaveChangesAsync(cancellationToken);

        cacheAccessToken(token);
        await synchroniseCalendarListAsync(token.AccessToken, connection, cancellationToken);
    }

    public async Task UpdateSourcesAsync(UpdateGoogleCalendarSourcesRequest update, CancellationToken cancellationToken)
    {
        var updates = update.Calendars.ToDictionary(item => item.Id);
        var sources = await dbContext.GoogleCalendarSources
            .Where(source => updates.Keys.Contains(source.Id))
            .ToArrayAsync(cancellationToken);

        foreach (var source in sources)
        {
            var next = updates[source.Id];
            var familyMemberName = next.FamilyMemberName.Trim();
            var avatarUrl = string.IsNullOrWhiteSpace(next.AvatarUrl) ? null : next.AvatarUrl.Trim();
            if (familyMemberName.Length is < 1 or > 80
                || !HexColour.IsMatch(next.Colour)
                || avatarUrl is not null && !AllowedAvatarUrls.Contains(avatarUrl))
            {
                throw new GoogleCalendarValidationException("Each selected calendar needs a family label, a six-digit hex colour, and a valid profile picture choice.");
            }

            source.FamilyMemberName = familyMemberName;
            source.Colour = next.Colour.ToLowerInvariant();
            source.AvatarUrl = avatarUrl;
            source.Enabled = next.Enabled;
        }

        await dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task DisconnectAsync(CancellationToken cancellationToken)
    {
        await dbContext.GoogleCalendarSources.ExecuteDeleteAsync(cancellationToken);
        await dbContext.GoogleCalendarConnections.ExecuteDeleteAsync(cancellationToken);
        memoryCache.Remove(AccessTokenCacheKey);
    }

    public async Task<IReadOnlyList<GoogleCalendarSourceSummary>> GetEnabledSourcesAsync(CancellationToken cancellationToken) =>
        await dbContext.GoogleCalendarSources
            .AsNoTracking()
            .Where(source => source.Enabled)
            .OrderByDescending(source => source.IsPrimary)
            .ThenBy(source => source.DisplayName)
            .Select(source => new GoogleCalendarSourceSummary(
                source.Id,
                source.DisplayName,
                source.FamilyMemberName,
                source.Colour,
                source.AvatarUrl,
                source.AccessRole,
                source.IsPrimary,
                source.Enabled))
            .ToArrayAsync(cancellationToken);

    public async Task<GoogleCalendarDay> GetDayAsync(DateOnly date, CancellationToken cancellationToken)
    {
        var range = await GetRangeAsync(date, date.AddDays(1), cancellationToken);
        var additional = range.Events
            .GroupBy(item => item.FamilyMemberName)
            .Sum(group => Math.Max(0, group.Count() - DashboardPreviewEventsPerFamilyMember));

        return new GoogleCalendarDay(range.Events, additional, range.LastSyncedAt);
    }

    public async Task<GoogleCalendarRange> GetRangeAsync(
        DateOnly startDateInclusive,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken)
    {
        if (endDateExclusive <= startDateInclusive)
        {
            throw new ArgumentOutOfRangeException(
                nameof(endDateExclusive),
                "The calendar range end must be after its start.");
        }

        var sources = await dbContext.GoogleCalendarSources
            .AsNoTracking()
            .Where(source => source.Enabled)
            .OrderByDescending(source => source.IsPrimary)
            .ThenBy(source => source.DisplayName)
            .ToArrayAsync(cancellationToken);

        if (sources.Length == 0)
        {
            throw new GoogleCalendarIntegrationException("Select at least one Google calendar in Settings.");
        }

        var connection = await dbContext.GoogleCalendarConnections.SingleOrDefaultAsync(cancellationToken)
            ?? throw new GoogleCalendarNotConnectedException();
        var accessToken = await getAccessTokenAsync(connection, cancellationToken);
        var settings = await dbContext.HouseholdSettings.AsNoTracking().SingleAsync(cancellationToken);
        var timeZone = findTimeZone(settings.TimeZone);
        var start = atStartOfDay(startDateInclusive, timeZone);
        var end = atStartOfDay(endDateExclusive, timeZone);

        var fetches = sources.Select(source => fetchEventsAsync(source, accessToken, start, end, settings.TimeZone, cancellationToken));
        var eventGroups = await Task.WhenAll(fetches);
        var events = eventGroups
            .SelectMany(group => group)
            .OrderBy(item => item.StartsAt)
            .ToArray();

        connection.LastSuccessfulSyncAtUtc = timeProvider.GetUtcNow();
        connection.UpdatedAtUtc = timeProvider.GetUtcNow();
        await dbContext.SaveChangesAsync(cancellationToken);

        return new GoogleCalendarRange(
            startDateInclusive,
            endDateExclusive,
            events,
            connection.LastSuccessfulSyncAtUtc.Value);
    }

    public async Task<CreatedGoogleCalendarEvent> CreateEventAsync(
        CreateGoogleCalendarEventRequest request,
        CancellationToken cancellationToken)
    {
        var title = request.Title?.Trim() ?? string.Empty;
        if (title.Length is < 1 or > 200)
        {
            throw new GoogleCalendarValidationException("Enter an event title between 1 and 200 characters.");
        }

        if (!request.IsAllDay && request.Time is null)
        {
            throw new GoogleCalendarValidationException("Choose a time or make the event all day.");
        }

        if (request.DurationMinutes is < 15 or > 1_440)
        {
            throw new GoogleCalendarValidationException("Event duration must be between 15 minutes and 24 hours.");
        }

        var source = await dbContext.GoogleCalendarSources
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == request.CalendarSourceId && item.Enabled, cancellationToken)
            ?? throw new GoogleCalendarValidationException("Choose an enabled family calendar.");
        if (source.AccessRole is not ("owner" or "writer"))
        {
            throw new GoogleCalendarValidationException($"{source.DisplayName} is read-only. Choose a calendar you can edit.");
        }

        var connection = await dbContext.GoogleCalendarConnections.SingleOrDefaultAsync(cancellationToken)
            ?? throw new GoogleCalendarNotConnectedException();
        var accessToken = await getAccessTokenAsync(connection, cancellationToken);
        var settings = await dbContext.HouseholdSettings.AsNoTracking().SingleAsync(cancellationToken);
        var timeZone = findTimeZone(settings.TimeZone);

        object start;
        object end;
        if (request.IsAllDay)
        {
            start = new { date = request.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) };
            end = new { date = request.Date.AddDays(1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) };
        }
        else
        {
            var localStart = DateTime.SpecifyKind(
                request.Date.ToDateTime(request.Time!.Value),
                DateTimeKind.Unspecified);
            var startsAt = new DateTimeOffset(localStart, timeZone.GetUtcOffset(localStart));
            var endsAt = startsAt.AddMinutes(request.DurationMinutes);
            start = new { dateTime = startsAt.ToString("O", CultureInfo.InvariantCulture), timeZone = settings.TimeZone };
            end = new { dateTime = endsAt.ToString("O", CultureInfo.InvariantCulture), timeZone = settings.TimeZone };
        }

        var calendarId = Uri.EscapeDataString(source.CalendarId);
        var url = $"https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events";
        using var httpRequest = createAuthenticatedRequest(HttpMethod.Post, url, accessToken);
        httpRequest.Content = JsonContent.Create(new
        {
            summary = title,
            description = normaliseOptional(request.Description, 8_000),
            location = normaliseOptional(request.Location, 1_000),
            start,
            end,
        });
        using var response = await createClient().SendAsync(httpRequest, cancellationToken);
        if (response.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden)
        {
            throw new GoogleCalendarIntegrationException(
                "Reconnect Google Calendar in Settings once to allow House Hub to create events.");
        }
        if (!response.IsSuccessStatusCode)
        {
            throw new GoogleCalendarIntegrationException("Google Calendar could not save this event.");
        }

        var created = await readJsonAsync<GoogleEvent>(response, cancellationToken);
        connection.LastSuccessfulSyncAtUtc = timeProvider.GetUtcNow();
        connection.UpdatedAtUtc = connection.LastSuccessfulSyncAtUtc.Value;
        await dbContext.SaveChangesAsync(cancellationToken);
        return new CreatedGoogleCalendarEvent(
            firstNonEmpty(created?.Id, Guid.NewGuid().ToString("N")),
            title,
            source.FamilyMemberName,
            connection.UpdatedAtUtc);
    }

    public string GetSettingsRedirectUrl(bool connected, string? error = null)
    {
        var path = connected ? "/settings?google=connected" : "/settings?google=error";
        if (!string.IsNullOrWhiteSpace(error))
        {
            path += $"&message={Uri.EscapeDataString(error)}";
        }

        return string.IsNullOrWhiteSpace(options.Value.FrontendBaseUrl)
            ? path
            : $"{options.Value.FrontendBaseUrl.TrimEnd('/')}{path}";
    }

    private async Task<TokenResponse> exchangeAuthorizationCodeAsync(string code, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://oauth2.googleapis.com/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["code"] = code,
                ["client_id"] = options.Value.ClientId,
                ["client_secret"] = options.Value.ClientSecret,
                ["redirect_uri"] = options.Value.RedirectUri,
                ["grant_type"] = "authorization_code"
            })
        };

        using var response = await createClient().SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new GoogleCalendarIntegrationException("Google rejected the authorization response. Check the OAuth client and redirect URI.");
        }

        return await readJsonAsync<TokenResponse>(response, cancellationToken)
            ?? throw new GoogleCalendarIntegrationException("Google returned an empty authorization response.");
    }

    private async Task<string> getAccessTokenAsync(GoogleCalendarConnection connection, CancellationToken cancellationToken)
    {
        if (memoryCache.TryGetValue<string>(AccessTokenCacheKey, out var cached) && !string.IsNullOrWhiteSpace(cached))
        {
            return cached;
        }

        string refreshToken;
        try
        {
            refreshToken = tokenProtector.Unprotect(connection.EncryptedRefreshToken);
        }
        catch (Exception exception) when (exception is CryptographicException or FormatException)
        {
            throw new GoogleCalendarIntegrationException("The saved Google connection can no longer be decrypted. Reconnect Google Calendar.");
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, "https://oauth2.googleapis.com/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["client_id"] = options.Value.ClientId,
                ["client_secret"] = options.Value.ClientSecret,
                ["refresh_token"] = refreshToken,
                ["grant_type"] = "refresh_token"
            })
        };

        using var response = await createClient().SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new GoogleCalendarIntegrationException("Google Calendar needs to be reconnected.");
        }

        var token = await readJsonAsync<TokenResponse>(response, cancellationToken)
            ?? throw new GoogleCalendarIntegrationException("Google returned an empty token response.");
        cacheAccessToken(token);
        return token.AccessToken;
    }

    private async Task synchroniseCalendarListAsync(
        string accessToken,
        GoogleCalendarConnection connection,
        CancellationToken cancellationToken)
    {
        var url = QueryHelpers.AddQueryString(
            "https://www.googleapis.com/calendar/v3/users/me/calendarList",
            new Dictionary<string, string?>
            {
                ["minAccessRole"] = "reader",
                ["showHidden"] = "false",
                ["maxResults"] = "250"
            });
        using var request = createAuthenticatedRequest(HttpMethod.Get, url, accessToken);
        using var response = await createClient().SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new GoogleCalendarIntegrationException("House Hub connected, but could not read the Google calendar list.");
        }

        var result = await readJsonAsync<CalendarListResponse>(response, cancellationToken)
            ?? new CalendarListResponse();
        var existing = await dbContext.GoogleCalendarSources.ToDictionaryAsync(source => source.CalendarId, cancellationToken);

        foreach (var item in result.Items.Where(item => !string.IsNullOrWhiteSpace(item.Id)))
        {
            var displayName = firstNonEmpty(item.SummaryOverride, item.Summary, "Unnamed calendar");
            if (!existing.TryGetValue(item.Id, out var source))
            {
                source = new GoogleCalendarSource
                {
                    CalendarId = item.Id,
                    FamilyMemberName = displayName,
                    Enabled = item.Primary || item.AccessRole is "owner" or "writer"
                };
                dbContext.GoogleCalendarSources.Add(source);
                existing[item.Id] = source;
            }

            source.DisplayName = displayName;
            source.AccessRole = firstNonEmpty(item.AccessRole, "reader");
            source.IsPrimary = item.Primary;
            source.Colour = normaliseColour(item.BackgroundColor, source.Colour);
        }

        var returnedIds = result.Items.Select(item => item.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var stale in existing.Values.Where(source => !returnedIds.Contains(source.CalendarId)))
        {
            dbContext.GoogleCalendarSources.Remove(stale);
        }

        connection.AccountLabel = result.Items.FirstOrDefault(item => item.Primary)?.Id;
        connection.LastSuccessfulSyncAtUtc = timeProvider.GetUtcNow();
        connection.UpdatedAtUtc = timeProvider.GetUtcNow();
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    private async Task<IReadOnlyList<GoogleCalendarEvent>> fetchEventsAsync(
        GoogleCalendarSource source,
        string accessToken,
        DateTimeOffset start,
        DateTimeOffset end,
        string timeZoneId,
        CancellationToken cancellationToken)
    {
        var calendarId = Uri.EscapeDataString(source.CalendarId);
        var endpoint = $"https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events";
        var events = new List<GoogleCalendarEvent>();
        string? pageToken = null;

        do
        {
            var url = QueryHelpers.AddQueryString(endpoint, new Dictionary<string, string?>
            {
                ["timeMin"] = start.ToString("O", CultureInfo.InvariantCulture),
                ["timeMax"] = end.ToString("O", CultureInfo.InvariantCulture),
                ["singleEvents"] = "true",
                ["orderBy"] = "startTime",
                ["showDeleted"] = "false",
                ["maxResults"] = "2500",
                ["timeZone"] = timeZoneId,
                ["pageToken"] = pageToken
            });
            using var request = createAuthenticatedRequest(HttpMethod.Get, url, accessToken);
            using var response = await createClient().SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                throw new GoogleCalendarIntegrationException($"Google could not refresh the calendar named {source.DisplayName}.");
            }

            var result = await readJsonAsync<EventListResponse>(response, cancellationToken)
                ?? new EventListResponse();
            events.AddRange(result.Items
                .Where(item => !string.Equals(item.Status, "cancelled", StringComparison.OrdinalIgnoreCase))
                .Select(item => mapEvent(source, item, start.Offset))
                .Where(item => item is not null)
                .Cast<GoogleCalendarEvent>());
            pageToken = string.IsNullOrWhiteSpace(result.NextPageToken) ? null : result.NextPageToken;
        }
        while (pageToken is not null);

        return events;
    }

    private static GoogleCalendarEvent? mapEvent(GoogleCalendarSource source, GoogleEvent item, TimeSpan defaultOffset)
    {
        var allDay = string.IsNullOrWhiteSpace(item.Start.DateTime) && !string.IsNullOrWhiteSpace(item.Start.Date);
        if (!tryParseEventDate(item.Start, defaultOffset, out var startsAt))
        {
            return null;
        }

        DateTimeOffset? endsAt = tryParseEventDate(item.End, defaultOffset, out var parsedEnd)
            ? parsedEnd
            : null;
        return new GoogleCalendarEvent(
            $"google-{source.Id}-{firstNonEmpty(item.Id, item.ICalUid, Guid.NewGuid().ToString("N"))}",
            firstNonEmpty(item.Summary, "Untitled event"),
            source.FamilyMemberName,
            source.Colour,
            startsAt,
            endsAt,
            allDay,
            string.IsNullOrWhiteSpace(item.Location) ? null : item.Location,
            string.IsNullOrWhiteSpace(item.Description) ? null : item.Description);
    }

    private static bool tryParseEventDate(GoogleEventDate value, TimeSpan defaultOffset, out DateTimeOffset dateTime)
    {
        if (!string.IsNullOrWhiteSpace(value.DateTime)
            && DateTimeOffset.TryParse(value.DateTime, CultureInfo.InvariantCulture, DateTimeStyles.AllowWhiteSpaces, out dateTime))
        {
            return true;
        }

        if (!string.IsNullOrWhiteSpace(value.Date)
            && DateOnly.TryParse(value.Date, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
        {
            dateTime = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), defaultOffset);
            return true;
        }

        dateTime = default;
        return false;
    }

    private void cacheAccessToken(TokenResponse token)
    {
        var lifetime = TimeSpan.FromSeconds(Math.Max(60, token.ExpiresIn - 60));
        memoryCache.Set(AccessTokenCacheKey, token.AccessToken, lifetime);
    }

    private HttpClient createClient() => httpClientFactory.CreateClient("GoogleCalendar");

    private static HttpRequestMessage createAuthenticatedRequest(HttpMethod method, string url, string accessToken)
    {
        var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        return request;
    }

    private static async Task<T?> readJsonAsync<T>(HttpResponseMessage response, CancellationToken cancellationToken) =>
        await JsonSerializer.DeserializeAsync<T>(
            await response.Content.ReadAsStreamAsync(cancellationToken),
            JsonOptions,
            cancellationToken);

    private void validateState(string state)
    {
        try
        {
            var payload = stateProtector.Unprotect(state);
            if (!string.Equals(payload, StatePayload, StringComparison.Ordinal))
            {
                throw new GoogleCalendarIntegrationException("The Google connection request was not recognised.");
            }
        }
        catch (CryptographicException)
        {
            throw new GoogleCalendarIntegrationException("The Google connection request expired. Start it again from Settings.");
        }
    }

    private void ensureCredentialsConfigured()
    {
        if (!options.Value.IsConfigured)
        {
            throw new GoogleCalendarNotConfiguredException();
        }
    }

    private static string normaliseColour(string? colour, string fallback) =>
        colour is not null && HexColour.IsMatch(colour) ? colour.ToLowerInvariant() : fallback;

    private static string firstNonEmpty(params string?[] values) =>
        values.First(value => !string.IsNullOrWhiteSpace(value))!;

    private static string? normaliseOptional(string? value, int maxLength)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed)) return null;
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    private static TimeZoneInfo findTimeZone(string timeZoneId)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.Local;
        }
    }

    private static DateTimeOffset atStartOfDay(DateOnly date, TimeZoneInfo timeZone)
    {
        var local = DateTime.SpecifyKind(date.ToDateTime(TimeOnly.MinValue), DateTimeKind.Unspecified);
        return new DateTimeOffset(local, timeZone.GetUtcOffset(local));
    }

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed class TokenResponse
    {
        [JsonPropertyName("access_token")]
        public string AccessToken { get; init; } = string.Empty;

        [JsonPropertyName("refresh_token")]
        public string RefreshToken { get; init; } = string.Empty;

        [JsonPropertyName("expires_in")]
        public int ExpiresIn { get; init; } = 3600;
    }

    private sealed class CalendarListResponse
    {
        public IReadOnlyList<CalendarListItem> Items { get; init; } = [];
    }

    private sealed class CalendarListItem
    {
        public string Id { get; init; } = string.Empty;
        public string? Summary { get; init; }
        public string? SummaryOverride { get; init; }
        public string? BackgroundColor { get; init; }
        public string? AccessRole { get; init; }
        public bool Primary { get; init; }
    }

    private sealed class EventListResponse
    {
        public IReadOnlyList<GoogleEvent> Items { get; init; } = [];
        public string? NextPageToken { get; init; }
    }

    private sealed class GoogleEvent
    {
        public string? Id { get; init; }
        public string? ICalUid { get; init; }
        public string? Summary { get; init; }
        public string? Description { get; init; }
        public string? Location { get; init; }
        public string? Status { get; init; }
        public GoogleEventDate Start { get; init; } = new();
        public GoogleEventDate End { get; init; } = new();
    }

    private sealed class GoogleEventDate
    {
        public string? Date { get; init; }
        public string? DateTime { get; init; }
    }
}

public class GoogleCalendarIntegrationException(string message) : Exception(message);
public sealed class GoogleCalendarNotConnectedException() : GoogleCalendarIntegrationException("Google Calendar is not connected.");
public sealed class GoogleCalendarNotConfiguredException() : GoogleCalendarIntegrationException("Google Calendar OAuth credentials are not configured.");
public sealed class GoogleCalendarValidationException(string message) : GoogleCalendarIntegrationException(message);

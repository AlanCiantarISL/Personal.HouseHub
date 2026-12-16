using System.Net;
using System.Text;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Splitwise;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class SplitwiseClientTests
{
    [Fact]
    public async Task CurrentUserUsesBearerAuthenticationAndMapsSafeProfileData()
    {
        var handler = new CaptureHandler(response(
            HttpStatusCode.OK,
            """
            {
              "user": {
                "id": 17,
                "first_name": "Alan",
                "last_name": "Ciantar",
                "email": "alan@example.test",
                "picture": { "medium": "https://images.example.test/alan.jpg" }
              }
            }
            """));
        var client = createClient(handler);

        var user = await client.GetCurrentUserAsync(CancellationToken.None);

        Assert.Equal(17, user.Id);
        Assert.Equal("Alan Ciantar", user.DisplayName);
        Assert.Equal("https://images.example.test/alan.jpg", user.PictureUrl);
        var request = Assert.Single(handler.Requests);
        Assert.Equal("Bearer", request.AuthorizationScheme);
        Assert.Equal("personal-api-key", request.AuthorizationParameter);
        Assert.Equal("/api/v3.0/get_current_user", request.Path);
    }

    [Fact]
    public async Task ExpensesQueryMapsSharesAndDoesNotReturnDeletedExpenses()
    {
        var handler = new CaptureHandler(response(
            HttpStatusCode.OK,
            """
            {
              "expenses": [
                {
                  "id": 901,
                  "description": "Weekly shop",
                  "details": "Household food",
                  "cost": "42.30",
                  "currency_code": "EUR",
                  "date": "2026-07-23T12:00:00Z",
                  "group_id": 55,
                  "category": { "id": 12, "name": "Groceries" },
                  "users": [
                    {
                      "user_id": 17,
                      "user": { "id": 17, "first_name": "Alan" },
                      "paid_share": "42.30",
                      "owed_share": "21.15"
                    },
                    {
                      "user_id": 18,
                      "user": { "id": 18, "first_name": "Yanica" },
                      "paid_share": "0.00",
                      "owed_share": "21.15"
                    }
                  ]
                },
                {
                  "id": 902,
                  "description": "Deleted",
                  "cost": "5.00",
                  "deleted_at": "2026-07-23T13:00:00Z"
                }
              ]
            }
            """));
        var client = createClient(handler);

        var expenses = await client.GetExpensesAsync(
            new SplitwiseExpenseQuery(GroupId: 55, Limit: 25),
            CancellationToken.None);

        var expense = Assert.Single(expenses);
        Assert.Equal(42.30m, expense.Cost);
        Assert.Equal("Groceries", expense.CategoryName);
        Assert.Collection(
            expense.Participants,
            share =>
            {
                Assert.Equal("Alan", share.DisplayName);
                Assert.Equal(42.30m, share.PaidShare);
                Assert.Equal(21.15m, share.OwedShare);
            },
            share => Assert.Equal("Yanica", share.DisplayName));
        Assert.Equal(
            "/api/v3.0/get_expenses?limit=25&offset=0&group_id=55",
            Assert.Single(handler.Requests).PathAndQuery);
    }

    [Fact]
    public async Task CreateExpenseSendsExactFlattenedSharesAndChecksErrors()
    {
        var successHandler = new CaptureHandler(response(
            HttpStatusCode.OK,
            """
            {
              "expenses": [
                {
                  "id": 903,
                  "description": "Dinner",
                  "cost": "10.00",
                  "currency_code": "EUR",
                  "date": "2026-07-23T12:00:00Z",
                  "group_id": 55,
                  "users": []
                }
              ],
              "errors": {}
            }
            """));
        var client = createClient(successHandler);
        var shares = SplitwiseExpenseAllocator.AllocateEqually(10m, 17, [17, 18, 19]);

        var created = await client.CreateExpenseAsync(
            new SplitwiseExpenseCommand(
                "Dinner",
                10m,
                55,
                "EUR",
                DateTimeOffset.Parse("2026-07-23T12:00:00Z"),
                15,
                "Family meal",
                shares),
            CancellationToken.None);

        Assert.Equal(903, created.Id);
        var body = Assert.Single(successHandler.Requests).Body;
        Assert.Contains("\"users__0__paid_share\":\"10.00\"", body);
        Assert.Contains("\"users__0__owed_share\":\"3.34\"", body);
        Assert.Contains("\"users__1__owed_share\":\"3.33\"", body);
        Assert.Contains("\"users__2__owed_share\":\"3.33\"", body);
        Assert.Contains("\"group_id\":55", body);
        Assert.Contains("\"category_id\":15", body);

        var rejectedClient = createClient(new CaptureHandler(response(
            HttpStatusCode.OK,
            """{ "expenses": [], "errors": { "base": ["invalid split"] } }""")));
        await Assert.ThrowsAsync<SplitwiseValidationException>(() =>
            rejectedClient.CreateExpenseAsync(
                new SplitwiseExpenseCommand(
                    "Dinner",
                    10m,
                    55,
                    "EUR",
                    DateTimeOffset.UtcNow,
                    null,
                    null,
                    shares),
                CancellationToken.None));
    }

    [Fact]
    public async Task UpstreamFailuresNeverExposeTokenOrResponseBody()
    {
        const string secretBody = "personal-api-key plus private upstream diagnostics";
        var client = createClient(new CaptureHandler(response(
            HttpStatusCode.InternalServerError,
            secretBody)));

        var exception = await Assert.ThrowsAsync<SplitwiseIntegrationException>(() =>
            client.GetGroupsAsync(CancellationToken.None));

        Assert.DoesNotContain("personal-api-key", exception.Message);
        Assert.DoesNotContain("private upstream diagnostics", exception.Message);
    }

    [Fact]
    public async Task UpstreamValidationAndPermissionFailuresRemainActionable()
    {
        var validationClient = createClient(new CaptureHandler(response(
            HttpStatusCode.BadRequest,
            """{ "errors": { "base": ["private diagnostics"] } }""")));
        var permissionClient = createClient(new CaptureHandler(response(
            HttpStatusCode.Forbidden,
            """{ "error": "private diagnostics" }""")));

        var validation = await Assert.ThrowsAsync<SplitwiseValidationException>(() =>
            validationClient.GetGroupsAsync(CancellationToken.None));
        var permission = await Assert.ThrowsAsync<SplitwisePermissionException>(() =>
            permissionClient.GetGroupsAsync(CancellationToken.None));

        Assert.Contains("rejected", validation.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("did not allow", permission.Message, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("private diagnostics", validation.Message);
        Assert.DoesNotContain("private diagnostics", permission.Message);
    }

    [Fact]
    public async Task MalformedFinancialDataIsRejectedInsteadOfInventingZeroValues()
    {
        var client = createClient(new CaptureHandler(response(
            HttpStatusCode.OK,
            """
            {
              "expenses": [
                {
                  "id": 901,
                  "description": "Unreadable",
                  "cost": "not-money",
                  "currency_code": "EUR",
                  "date": "2026-07-23T12:00:00Z",
                  "users": []
                }
              ]
            }
            """)));

        var exception = await Assert.ThrowsAsync<SplitwiseIntegrationException>(() =>
            client.GetExpensesAsync(new SplitwiseExpenseQuery(), CancellationToken.None));

        Assert.Contains("unreadable", exception.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task DisabledConfigurationDoesNotContactSplitwise()
    {
        var handler = new CaptureHandler();
        var client = createClient(handler, enabled: false);

        await Assert.ThrowsAsync<SplitwiseNotConfiguredException>(() =>
            client.GetFriendsAsync(CancellationToken.None));

        Assert.Empty(handler.Requests);
    }

    private static SplitwiseClient createClient(
        HttpMessageHandler handler,
        bool enabled = true)
    {
        var httpClient = new HttpClient(handler)
        {
            BaseAddress = new Uri("https://secure.splitwise.com/api/v3.0/")
        };
        return new SplitwiseClient(
            httpClient,
            Options.Create(new SplitwiseOptions
            {
                Enabled = enabled,
                AccessToken = "personal-api-key",
                DefaultCurrency = "EUR"
            }));
    }

    private static HttpResponseMessage response(
        HttpStatusCode statusCode,
        string content) => new(statusCode)
        {
            Content = new StringContent(content, Encoding.UTF8, "application/json")
        };

    private sealed record CapturedRequest(
        string Path,
        string PathAndQuery,
        string Body,
        string? AuthorizationScheme,
        string? AuthorizationParameter);

    private sealed class CaptureHandler(
        params HttpResponseMessage[] responses) : HttpMessageHandler
    {
        private readonly Queue<HttpResponseMessage> remainingResponses = new(responses);

        public List<CapturedRequest> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            var body = request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken);
            Requests.Add(new CapturedRequest(
                request.RequestUri?.AbsolutePath ?? string.Empty,
                request.RequestUri?.PathAndQuery ?? string.Empty,
                body,
                request.Headers.Authorization?.Scheme,
                request.Headers.Authorization?.Parameter));
            if (remainingResponses.Count == 0)
            {
                throw new InvalidOperationException("Unexpected Splitwise request.");
            }

            return remainingResponses.Dequeue();
        }
    }
}

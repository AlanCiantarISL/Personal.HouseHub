using System.Net;
using System.Net.Http.Json;
using HouseHub.Api.Features.Splitwise;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class SplitwiseEndpointTests
{
    [Fact]
    public async Task ReadsLiveDataFromTheServerOnlyIntegration()
    {
        await using var application = new SplitwiseApiFactory();
        using var client = application.CreateClient();

        var status = await client.GetFromJsonAsync<SplitwiseStatus>(
            "/api/integrations/splitwise/status");
        var groups = await client.GetFromJsonAsync<SplitwiseDataSnapshot<SplitwiseGroup>>(
            "/api/integrations/splitwise/groups");
        var expenses = await client.GetFromJsonAsync<SplitwiseDataSnapshot<SplitwiseExpense>>(
            "/api/integrations/splitwise/expenses?groupId=55&limit=25");

        Assert.NotNull(status);
        Assert.Equal(SplitwiseStates.Connected, status.State);
        Assert.Equal("Alan", status.CurrentUser?.DisplayName);
        Assert.Equal(55, status.DefaultGroupId);
        Assert.Equal("EUR", status.DefaultCurrency);
        Assert.Equal("Family", Assert.Single(groups!.Items).Name);
        Assert.Equal("Weekly shop", Assert.Single(expenses!.Items).Description);
        Assert.Equal(55, application.FakeClient.LastExpenseQuery?.GroupId);
        Assert.Equal(25, application.FakeClient.LastExpenseQuery?.Limit);
    }

    [Fact]
    public async Task CreateRequiresParentModeAndUsesValidatedShares()
    {
        await using var application = new SplitwiseApiFactory();
        using var client = application.CreateClient();
        var request = new CreateSplitwiseExpenseRequest(
            "Dinner",
            12.01m,
            55,
            17,
            [17, 18],
            "EUR",
            DateTimeOffset.Parse("2026-07-25T12:00:00Z"),
            12,
            "Family meal");

        var unauthorized = await client.PostAsJsonAsync(
            "/api/integrations/splitwise/expenses",
            request);

        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        Assert.Null(application.FakeClient.LastCreateCommand);

        var unlockResponse = await client.PostAsJsonAsync(
            "/api/parent-mode/unlock",
            new { pin = "1357" });
        unlockResponse.EnsureSuccessStatusCode();
        var session = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        client.DefaultRequestHeaders.Add("X-Parent-Mode", session!.Token);

        var response = await client.PostAsJsonAsync(
            "/api/integrations/splitwise/expenses",
            request);

        response.EnsureSuccessStatusCode();
        var created = await response.Content.ReadFromJsonAsync<SplitwiseExpense>();
        Assert.Equal(901, created?.Id);
        var command = Assert.IsType<SplitwiseExpenseCommand>(
            application.FakeClient.LastCreateCommand);
        Assert.Collection(
            command.Shares,
            payer =>
            {
                Assert.Equal(17, payer.UserId);
                Assert.Equal(12.01m, payer.PaidShare);
                Assert.Equal(6.01m, payer.OwedShare);
            },
            participant =>
            {
                Assert.Equal(18, participant.UserId);
                Assert.Equal(0m, participant.PaidShare);
                Assert.Equal(6m, participant.OwedShare);
            });
    }

    private sealed record ParentSessionResponse(string Token, DateTimeOffset ExpiresAt);

    private sealed class SplitwiseApiFactory : WebApplicationFactory<Program>
    {
        private readonly string temporaryRoot = Path.Combine(
            Path.GetTempPath(),
            $"househub-splitwise-api-tests-{Guid.NewGuid():N}");

        public FakeSplitwiseClient FakeClient { get; } = new();

        public SplitwiseApiFactory() => Directory.CreateDirectory(temporaryRoot);

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            var connectionString = $"Data Source={Path.Combine(temporaryRoot, "househub.db")}";
            builder.UseEnvironment("Testing");
            builder.UseSetting("ConnectionStrings:HouseHub", connectionString);
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:HouseHub"] = connectionString,
                    ["DataProtection:KeysPath"] = Path.Combine(temporaryRoot, "keys"),
                    ["ParentMode:Pin"] = "1357",
                    ["ParentMode:SessionMinutes"] = "5",
                    ["Splitwise:Enabled"] = "true",
                    ["Splitwise:AccessToken"] = "test-token-never-sent",
                    ["Splitwise:DefaultGroupId"] = "55",
                    ["Splitwise:DefaultCurrency"] = "EUR"
                });
            });
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<ISplitwiseClient>();
                services.AddSingleton<ISplitwiseClient>(FakeClient);
            });
        }

        public override async ValueTask DisposeAsync()
        {
            await base.DisposeAsync();
            SqliteConnection.ClearAllPools();
            if (Directory.Exists(temporaryRoot))
            {
                Directory.Delete(temporaryRoot, recursive: true);
            }
        }
    }

    private sealed class FakeSplitwiseClient : ISplitwiseClient
    {
        private static readonly SplitwisePerson CurrentUser = new(17, "Alan", null);
        private static readonly SplitwisePerson OtherMember = new(18, "Yanica", null);
        private static readonly SplitwiseGroup FamilyGroup = new(
            55,
            "Family",
            "home",
            [CurrentUser, OtherMember]);
        private static readonly SplitwiseCategoryGroup FoodCategory = new(
            1,
            "Food and drink",
            null,
            [new SplitwiseCategory(12, "Groceries", null)]);

        public SplitwiseExpenseQuery? LastExpenseQuery { get; private set; }
        public SplitwiseExpenseCommand? LastCreateCommand { get; private set; }

        public Task<SplitwisePerson> GetCurrentUserAsync(
            CancellationToken cancellationToken) => Task.FromResult(CurrentUser);

        public Task<IReadOnlyList<SplitwiseGroup>> GetGroupsAsync(
            CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<SplitwiseGroup>>([FamilyGroup]);

        public Task<IReadOnlyList<SplitwiseFriend>> GetFriendsAsync(
            CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<SplitwiseFriend>>(
                [new SplitwiseFriend(18, "Yanica", null)]);

        public Task<IReadOnlyList<SplitwiseCategoryGroup>> GetCategoriesAsync(
            CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<SplitwiseCategoryGroup>>([FoodCategory]);

        public Task<IReadOnlyList<SplitwiseExpense>> GetExpensesAsync(
            SplitwiseExpenseQuery query,
            CancellationToken cancellationToken)
        {
            LastExpenseQuery = query;
            return Task.FromResult<IReadOnlyList<SplitwiseExpense>>(
            [
                new SplitwiseExpense(
                    900,
                    "Weekly shop",
                    null,
                    40m,
                    "EUR",
                    DateTimeOffset.Parse("2026-07-24T12:00:00Z"),
                    55,
                    12,
                    "Groceries",
                    [
                        new SplitwiseExpenseParticipant(17, "Alan", 40m, 20m),
                        new SplitwiseExpenseParticipant(18, "Yanica", 0m, 20m)
                    ])
            ]);
        }

        public Task<SplitwiseExpense> CreateExpenseAsync(
            SplitwiseExpenseCommand command,
            CancellationToken cancellationToken)
        {
            LastCreateCommand = command;
            return Task.FromResult(new SplitwiseExpense(
                901,
                command.Description,
                command.Details,
                command.Amount,
                command.CurrencyCode,
                command.Date,
                command.GroupId,
                command.CategoryId,
                "Groceries",
                command.Shares
                    .Select(share => new SplitwiseExpenseParticipant(
                        share.UserId,
                        share.UserId == 17 ? "Alan" : "Yanica",
                        share.PaidShare,
                        share.OwedShare))
                    .ToArray()));
        }
    }
}

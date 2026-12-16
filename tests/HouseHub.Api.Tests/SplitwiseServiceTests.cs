using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Splitwise;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class SplitwiseServiceTests
{
    [Fact]
    public async Task DisabledStatusAndSnapshotsAreHonestAndDoNotCallClient()
    {
        var client = new StubSplitwiseClient();
        var service = createService(client, enabled: false);

        var status = await service.GetStatusAsync(CancellationToken.None);
        var expenses = await service.GetExpensesAsync(
            new SplitwiseExpenseQuery(),
            CancellationToken.None);

        Assert.Equal(SplitwiseStates.Disabled, status.State);
        Assert.Equal(SplitwiseStates.NotConfigured, expenses.State);
        Assert.Empty(expenses.Items);
        Assert.Equal(0, client.CallCount);
    }

    [Fact]
    public async Task TemporaryFailureReturnsUnavailableInsteadOfInventingData()
    {
        var client = new StubSplitwiseClient
        {
            Exception = new SplitwiseIntegrationException(
                "House Hub could not reach Splitwise.")
        };
        var service = createService(client);

        var status = await service.GetStatusAsync(CancellationToken.None);
        var groups = await service.GetGroupsAsync(CancellationToken.None);

        Assert.Equal(SplitwiseStates.Unavailable, status.State);
        Assert.Equal(SplitwiseStates.Unavailable, groups.State);
        Assert.Empty(groups.Items);
        Assert.Contains("could not reach", groups.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task CreateValidatesAndAllocatesExactCentsBeforeCallingSplitwise()
    {
        var client = new StubSplitwiseClient();
        var service = createService(client);

        await service.CreateExpenseAsync(
            new CreateSplitwiseExpenseRequest(
                "Weekly shop",
                10m,
                55,
                17,
                [17, 18, 19],
                "eur",
                DateTimeOffset.Parse("2026-07-23T12:00:00Z"),
                12,
                "Family groceries"),
            CancellationToken.None);

        var command = Assert.IsType<SplitwiseExpenseCommand>(client.LastCreateCommand);
        Assert.Equal("EUR", command.CurrencyCode);
        Assert.Collection(
            command.Shares,
            share =>
            {
                Assert.Equal(10m, share.PaidShare);
                Assert.Equal(3.34m, share.OwedShare);
            },
            share => Assert.Equal(3.33m, share.OwedShare),
            share => Assert.Equal(3.33m, share.OwedShare));
    }

    [Fact]
    public async Task CreateRejectsPeopleOutsideTheSelectedGroupBeforeWriting()
    {
        var client = new StubSplitwiseClient();
        var service = createService(client);

        var exception = await Assert.ThrowsAsync<SplitwiseValidationException>(() =>
            service.CreateExpenseAsync(
                new CreateSplitwiseExpenseRequest(
                    "Weekly shop",
                    10m,
                    55,
                    17,
                    [17, 999],
                    "EUR",
                    null,
                    null,
                    null),
                CancellationToken.None));

        Assert.Contains("do not belong", exception.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Null(client.LastCreateCommand);
    }

    [Fact]
    public async Task NonGroupExpenseRequiresAnExplicitFriend()
    {
        var client = new StubSplitwiseClient();
        var service = createService(client);

        var exception = await Assert.ThrowsAsync<SplitwiseValidationException>(() =>
            service.CreateExpenseAsync(
                new CreateSplitwiseExpenseRequest(
                    "Coffee",
                    4m,
                    0,
                    17,
                    [17],
                    "EUR",
                    null,
                    null,
                    null),
                CancellationToken.None));

        Assert.Contains("at least one friend", exception.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Null(client.LastCreateCommand);
    }

    private static SplitwiseService createService(
        StubSplitwiseClient client,
        bool enabled = true) => new(
        client,
        Options.Create(new SplitwiseOptions
        {
            Enabled = enabled,
            AccessToken = "personal-api-key",
            DefaultGroupId = 55,
            DefaultCurrency = "EUR"
        }),
        new FixedTimeProvider(DateTimeOffset.Parse("2026-07-23T12:00:00Z")));

    private sealed class StubSplitwiseClient : ISplitwiseClient
    {
        public Exception? Exception { get; init; }
        public int CallCount { get; private set; }
        public SplitwiseExpenseCommand? LastCreateCommand { get; private set; }

        public Task<SplitwisePerson> GetCurrentUserAsync(CancellationToken cancellationToken)
        {
            countAndThrowIfNeeded();
            return Task.FromResult(new SplitwisePerson(17, "Alan", null));
        }

        public Task<IReadOnlyList<SplitwiseGroup>> GetGroupsAsync(
            CancellationToken cancellationToken)
        {
            countAndThrowIfNeeded();
            return Task.FromResult<IReadOnlyList<SplitwiseGroup>>(
            [
                new SplitwiseGroup(
                    55,
                    "Family",
                    "home",
                    [
                        new SplitwisePerson(17, "Alan", null),
                        new SplitwisePerson(18, "Yanica", null),
                        new SplitwisePerson(19, "Household", null)
                    ])
            ]);
        }

        public Task<IReadOnlyList<SplitwiseFriend>> GetFriendsAsync(
            CancellationToken cancellationToken)
        {
            countAndThrowIfNeeded();
            return Task.FromResult<IReadOnlyList<SplitwiseFriend>>(
            [
                new SplitwiseFriend(18, "Yanica", null)
            ]);
        }

        public Task<IReadOnlyList<SplitwiseCategoryGroup>> GetCategoriesAsync(
            CancellationToken cancellationToken)
        {
            countAndThrowIfNeeded();
            return Task.FromResult<IReadOnlyList<SplitwiseCategoryGroup>>(
            [
                new SplitwiseCategoryGroup(
                    1,
                    "Food and drink",
                    null,
                    [new SplitwiseCategory(12, "Groceries", null)])
            ]);
        }

        public Task<IReadOnlyList<SplitwiseExpense>> GetExpensesAsync(
            SplitwiseExpenseQuery query,
            CancellationToken cancellationToken)
        {
            countAndThrowIfNeeded();
            return Task.FromResult<IReadOnlyList<SplitwiseExpense>>([]);
        }

        public Task<SplitwiseExpense> CreateExpenseAsync(
            SplitwiseExpenseCommand command,
            CancellationToken cancellationToken)
        {
            countAndThrowIfNeeded();
            LastCreateCommand = command;
            return Task.FromResult(new SplitwiseExpense(
                1,
                command.Description,
                command.Details,
                command.Amount,
                command.CurrencyCode,
                command.Date,
                command.GroupId,
                command.CategoryId,
                null,
                []));
        }

        private void countAndThrowIfNeeded()
        {
            CallCount++;
            if (Exception is not null)
            {
                throw Exception;
            }
        }
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}

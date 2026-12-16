using HouseHub.Api.Features.ParentMode;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class ParentModeServiceTests
{
    [Fact]
    public void Unlock_WithCorrectPin_CreatesSession()
    {
        var clock = new AdjustableTimeProvider(DateTimeOffset.Parse("2026-07-21T08:00:00Z"));
        var service = createService(clock);

        var session = service.Unlock("1357");

        Assert.NotNull(session);
        Assert.Equal(clock.GetUtcNow().AddMinutes(5), session.ExpiresAt);
    }

    [Fact]
    public void Unlock_WithIncorrectPin_IsRejected()
    {
        var service = createService(new AdjustableTimeProvider(DateTimeOffset.UtcNow));

        Assert.Null(service.Unlock("9999"));
        var unconfigured = new ParentModeService(Options.Create(new ParentModeOptions()), TimeProvider.System);
        Assert.Null(unconfigured.Unlock(string.Empty));
    }

    [Fact]
    public void ValidateAndTouch_AfterExpiry_IsRejected()
    {
        var clock = new AdjustableTimeProvider(DateTimeOffset.Parse("2026-07-21T08:00:00Z"));
        var service = createService(clock);
        var session = service.Unlock("1357")!;
        clock.Advance(TimeSpan.FromMinutes(6));

        Assert.Null(service.ValidateAndTouch(session.Token));
    }

    [Fact]
    public void BackgroundReads_DoNotExtendTheUnlock()
    {
        var clock = new AdjustableTimeProvider(DateTimeOffset.UtcNow);
        var service = createService(clock);
        var session = service.Unlock("1357")!;
        clock.Advance(TimeSpan.FromMinutes(4));
        Assert.True(service.IsActive(session.Token));
        clock.Advance(TimeSpan.FromMinutes(1));
        Assert.False(service.IsActive(session.Token));
        Assert.Null(service.ValidateAndTouch(session.Token));
    }

    private static ParentModeService createService(TimeProvider timeProvider) => new(
        Options.Create(new ParentModeOptions { Pin = "1357", SessionMinutes = 5 }),
        timeProvider);

    private sealed class AdjustableTimeProvider(DateTimeOffset now) : TimeProvider
    {
        private DateTimeOffset current = now;
        public override DateTimeOffset GetUtcNow() => current;
        public void Advance(TimeSpan duration) => current = current.Add(duration);
    }
}

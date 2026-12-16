using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.ParentMode;

public interface IParentModeService
{
    ParentModeSession? Unlock(string pin);
    bool IsActive(string token);
    ParentModeSession? ValidateAndTouch(string token);
    void Lock(string token);
}

public sealed record ParentModeSession(string Token, DateTimeOffset ExpiresAt);

public sealed class ParentModeService(
    IOptions<ParentModeOptions> options,
    TimeProvider timeProvider) : IParentModeService
{
    private readonly ConcurrentDictionary<string, DateTimeOffset> sessions = new();

    public ParentModeSession? Unlock(string pin)
    {
        if (string.IsNullOrWhiteSpace(pin) || string.IsNullOrWhiteSpace(options.Value.Pin)
            || !pinsMatch(pin, options.Value.Pin))
        {
            return null;
        }

        pruneExpiredSessions();
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var expiresAt = getNewExpiry();
        sessions[token] = expiresAt;
        return new ParentModeSession(token, expiresAt);
    }

    // Background reads must not turn a shared iPad into a permanently unlocked session.
    public bool IsActive(string token) =>
        sessions.TryGetValue(token, out var expiresAt) && expiresAt > timeProvider.GetUtcNow();

    public ParentModeSession? ValidateAndTouch(string token)
    {
        while (sessions.TryGetValue(token, out var expiresAt))
        {
            if (expiresAt <= timeProvider.GetUtcNow())
            {
                sessions.TryRemove(new KeyValuePair<string, DateTimeOffset>(token, expiresAt));
                return null;
            }

            // A simultaneous lock must win over the renewal.
            var renewedExpiry = getNewExpiry();
            if (sessions.TryUpdate(token, renewedExpiry, expiresAt))
                return new ParentModeSession(token, renewedExpiry);
        }
        return null;
    }

    public void Lock(string token) => sessions.TryRemove(token, out _);

    private DateTimeOffset getNewExpiry() =>
        timeProvider.GetUtcNow().AddMinutes(Math.Clamp(options.Value.SessionMinutes, 1, 60));

    private void pruneExpiredSessions()
    {
        var now = timeProvider.GetUtcNow();
        foreach (var session in sessions.Where(session => session.Value <= now))
        {
            sessions.TryRemove(session);
        }
    }

    private static bool pinsMatch(string providedPin, string configuredPin)
    {
        var providedHash = SHA256.HashData(Encoding.UTF8.GetBytes(providedPin));
        var configuredHash = SHA256.HashData(Encoding.UTF8.GetBytes(configuredPin));
        return CryptographicOperations.FixedTimeEquals(providedHash, configuredHash);
    }
}

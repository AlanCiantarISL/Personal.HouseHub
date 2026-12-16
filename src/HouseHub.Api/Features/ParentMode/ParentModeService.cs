using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.ParentMode;

public interface IParentModeService
{
    ParentModeSession? Unlock(string pin);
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
        if (!pinsMatch(pin, options.Value.Pin))
        {
            return null;
        }

        pruneExpiredSessions();
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var expiresAt = getNewExpiry();
        sessions[token] = expiresAt;
        return new ParentModeSession(token, expiresAt);
    }

    public ParentModeSession? ValidateAndTouch(string token)
    {
        if (!sessions.TryGetValue(token, out var expiresAt))
        {
            return null;
        }

        if (expiresAt <= timeProvider.GetUtcNow())
        {
            sessions.TryRemove(token, out _);
            return null;
        }

        var renewedExpiry = getNewExpiry();
        sessions[token] = renewedExpiry;
        return new ParentModeSession(token, renewedExpiry);
    }

    public void Lock(string token) => sessions.TryRemove(token, out _);

    private DateTimeOffset getNewExpiry() =>
        timeProvider.GetUtcNow().AddMinutes(Math.Clamp(options.Value.SessionMinutes, 1, 60));

    private void pruneExpiredSessions()
    {
        var now = timeProvider.GetUtcNow();
        foreach (var session in sessions.Where(session => session.Value <= now))
        {
            sessions.TryRemove(session.Key, out _);
        }
    }

    private static bool pinsMatch(string providedPin, string configuredPin)
    {
        var providedHash = SHA256.HashData(Encoding.UTF8.GetBytes(providedPin));
        var configuredHash = SHA256.HashData(Encoding.UTF8.GetBytes(configuredPin));
        return CryptographicOperations.FixedTimeEquals(providedHash, configuredHash);
    }
}


using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace HouseHub.Api.Features.HouseholdSync;

// The Green runs one API. The feed is a cheap cache hint, not a second store:
// a restart changes the epoch and devices re-read the authoritative SQLite data.
public sealed record HouseholdCursor(Guid Epoch, Dictionary<string, long> Changes);

public sealed class HouseholdChangeFeed
{
    private readonly Guid epoch = Guid.NewGuid();
    private readonly Dictionary<string, long> changes = [];

    public HouseholdCursor Snapshot()
    {
        lock (changes) return new(epoch, new(changes));
    }

    internal void Publish(IEnumerable<string> keys)
    {
        lock (changes)
        {
            foreach (var key in keys)
                changes[key] = changes.GetValueOrDefault(key) + 1;
        }
    }
}

// One per DbContext. Capture the affected areas before EF clears change tracking,
// and publish only after a successful save, including if the caller disconnected.
internal sealed class HouseholdChangeInterceptor(HouseholdChangeFeed feed) : SaveChangesInterceptor
{
    private string[] pending = [];

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        pending = eventData.Context!.ChangeTracker.Entries()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .Select(e => e.Entity switch
            {
                HouseholdDataDocument document => document.Key,
                Data.Entities.Medicine => "medicines",
                HouseholdAttachment => "attachments",
                HouseholdSettings => "settings",
                _ => null
            })
            .OfType<string>()
            .Distinct()
            .ToArray();
        return new(result);
    }

    public override ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData, int result,
        CancellationToken cancellationToken = default)
    {
        if (result > 0) feed.Publish(pending);
        return new(result);
    }
}

using System.Text.Json;
using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using MedicineEntity = HouseHub.Api.Data.Entities.Medicine;

namespace HouseHub.Api.Features.Dashboard;

public sealed class AttentionFeedService(
    HouseHubDbContext dbContext,
    TimeProvider timeProvider) : IAttentionFeedService
{
    private static readonly string[] HouseholdKeys =
        ["upkeep", "pets", "warranties", "chores", "kids"];

    public async Task<IReadOnlyList<AttentionItem>> GetTodayAsync(
        CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(timeProvider.GetLocalNow().Date);
        var medicinesTask = dbContext.Medicines.AsNoTracking().ToArrayAsync(cancellationToken);
        var documentsTask = dbContext.HouseholdDataDocuments
            .AsNoTracking()
            .Where(document => HouseholdKeys.Contains(document.Key))
            .ToArrayAsync(cancellationToken);

        await Task.WhenAll(medicinesTask, documentsTask);

        var items = new List<AttentionItem>();
        addMedicineAttention(items, await medicinesTask, today);
        foreach (var document in await documentsTask)
        {
            addHouseholdDocumentAttention(items, document, today);
        }

        return items
            .OrderBy(item => severityRank(item.Severity))
            .ThenBy(item => item.Title, StringComparer.OrdinalIgnoreCase)
            .Take(12)
            .ToArray();
    }

    private static void addMedicineAttention(
        ICollection<AttentionItem> items,
        IReadOnlyList<MedicineEntity> medicines,
        DateOnly today)
    {
        foreach (var medicine in medicines
                     .Where(medicine => medicine.Status is MedicineStatus.Low or MedicineStatus.Finished)
                     .OrderByDescending(medicine => medicine.Status)
                     .Take(3))
        {
            var finished = medicine.Status == MedicineStatus.Finished;
            items.Add(new AttentionItem(
                $"medicine-stock-{medicine.Id:N}",
                "medicine",
                finished ? $"{medicine.Name} is finished" : $"{medicine.Name} is running low",
                finished
                    ? "Check whether it should be added to the pharmacy list."
                    : "There may not be enough left for the next time it is needed.",
                finished ? "warning" : "info",
                "/medicine"));
        }

        foreach (var medicine in medicines)
        {
            addMedicineDate(items, medicine, medicine.DiscardAfterDate, "discard", "Discard", today, 14);
            addMedicineDate(items, medicine, medicine.ManufacturerExpiryDate, "expiry", "Expiry", today, 30);
        }
    }

    private static void addMedicineDate(
        ICollection<AttentionItem> items,
        MedicineEntity medicine,
        DateOnly? date,
        string suffix,
        string label,
        DateOnly today,
        int upcomingDays)
    {
        if (date is null || date > today.AddDays(upcomingDays)) return;

        var days = date.Value.DayNumber - today.DayNumber;
        var title = days switch
        {
            < 0 => $"{medicine.Name} passed its {label.ToLowerInvariant()} date",
            0 => $"{medicine.Name}: {label.ToLowerInvariant()} today",
            1 => $"{medicine.Name}: {label.ToLowerInvariant()} tomorrow",
            _ => $"{medicine.Name}: {label.ToLowerInvariant()} in {days} days"
        };
        items.Add(new AttentionItem(
            $"medicine-{suffix}-{medicine.Id:N}",
            "medicine",
            title,
            date.Value.ToString("d MMMM yyyy"),
            days <= 1 ? "warning" : "info",
            "/medicine"));
    }

    private static void addHouseholdDocumentAttention(
        ICollection<AttentionItem> items,
        HouseholdDataDocument document,
        DateOnly today)
    {
        try
        {
            using var json = JsonDocument.Parse(document.JsonPayload);
            switch (document.Key)
            {
                case "upkeep":
                    addUpkeepAttention(items, json.RootElement, today);
                    break;
                case "pets":
                    addPetAttention(items, json.RootElement, today);
                    break;
                case "warranties":
                    addWarrantyAttention(items, json.RootElement, today);
                    break;
                case "chores":
                    addChoreAttention(items, json.RootElement, today);
                    break;
                case "kids":
                    addKidsAttention(items, json.RootElement);
                    break;
            }
        }
        catch (JsonException)
        {
            // A malformed optional module document must not break the household dashboard.
        }
    }

    private static void addUpkeepAttention(
        ICollection<AttentionItem> items,
        JsonElement root,
        DateOnly today)
    {
        if (root.ValueKind != JsonValueKind.Array) return;
        foreach (var task in root.EnumerateArray())
        {
            var id = getString(task, "id");
            var title = getString(task, "name");
            var lastCompleted = getDate(task, "lastCompleted");
            var intervalDays = getInt(task, "intervalDays");
            if (id is null || title is null || lastCompleted is null || intervalDays is null) continue;

            var due = lastCompleted.Value.AddDays(Math.Max(1, intervalDays.Value));
            var days = due.DayNumber - today.DayNumber;
            if (days > 7) continue;
            items.Add(new AttentionItem(
                $"upkeep-{id}",
                "upkeep",
                days < 0
                    ? $"{title} is overdue"
                    : days == 0
                        ? $"{title} is due today"
                        : $"{title} is due in {days} day{(days == 1 ? string.Empty : "s")}",
                getString(task, "area") ?? "Household upkeep",
                days <= 0 ? "warning" : "info",
                "/upkeep"));
        }
    }

    private static void addPetAttention(
        ICollection<AttentionItem> items,
        JsonElement root,
        DateOnly today)
    {
        if (!tryGetArray(root, "reminders", out var reminders)) return;
        var unscheduled = 0;
        foreach (var reminder in reminders.EnumerateArray())
        {
            var id = getString(reminder, "id");
            var title = getString(reminder, "title");
            var due = getDate(reminder, "nextDueDate");
            if (id is null || title is null) continue;
            if (due is null)
            {
                unscheduled++;
                continue;
            }

            var days = due.Value.DayNumber - today.DayNumber;
            if (days > 14) continue;
            items.Add(new AttentionItem(
                $"pet-{id}",
                "pet",
                days < 0
                    ? $"{title} is overdue"
                    : days == 0
                        ? $"{title} is due today"
                        : $"{title} is due in {days} day{(days == 1 ? string.Empty : "s")}",
                "Open Bailey’s care record to review or complete it.",
                days <= 0 ? "warning" : "info",
                "/pet"));
        }

        if (unscheduled > 0)
        {
            items.Add(new AttentionItem(
                "pet-unscheduled",
                "pet",
                $"{unscheduled} pet care schedule{(unscheduled == 1 ? " needs" : "s need")} a date",
                "Set the real due dates when the treatment history is available.",
                "info",
                "/pet"));
        }
    }

    private static void addWarrantyAttention(
        ICollection<AttentionItem> items,
        JsonElement root,
        DateOnly today)
    {
        if (root.ValueKind != JsonValueKind.Array) return;
        foreach (var warranty in root.EnumerateArray())
        {
            var id = getString(warranty, "id");
            var name = getString(warranty, "name");
            var expires = getDate(warranty, "expires");
            if (id is null || name is null || expires is null) continue;
            var days = expires.Value.DayNumber - today.DayNumber;
            if (days is < 0 or > 60) continue;
            items.Add(new AttentionItem(
                $"warranty-{id}",
                "warranty",
                days == 0
                    ? $"{name} warranty expires today"
                    : $"{name} warranty expires in {days} day{(days == 1 ? string.Empty : "s")}",
                "Keep receipts and supporting documents with the record.",
                days <= 14 ? "warning" : "info",
                "/warranty"));
        }
    }

    private static void addChoreAttention(
        ICollection<AttentionItem> items,
        JsonElement root,
        DateOnly today)
    {
        if (!tryGetArray(root, "chores", out var chores)) return;
        var dueCount = chores.EnumerateArray().Count(chore =>
        {
            var due = getDate(chore, "dueDate");
            return due is not null
                && due <= today
                && getBoolean(chore, "completed") is not true;
        });
        if (dueCount == 0) return;
        items.Add(new AttentionItem(
            "chores-due",
            "chores",
            $"{dueCount} household chore{(dueCount == 1 ? " needs" : "s need")} attention",
            "Open Chores to see what is due or overdue.",
            "info",
            "/chores"));
    }

    private static void addKidsAttention(ICollection<AttentionItem> items, JsonElement root)
    {
        if (!tryGetArray(root, "kids", out var kids)) return;
        var pending = 0;
        foreach (var kid in kids.EnumerateArray())
        {
            if (!tryGetArray(kid, "missions", out var missions)) continue;
            pending += missions.EnumerateArray().Count(mission =>
                string.Equals(getString(mission, "status"), "pending", StringComparison.OrdinalIgnoreCase));
        }
        if (pending == 0) return;
        items.Add(new AttentionItem(
            "kids-pending-approval",
            "kids",
            $"{pending} Star Quest mission{(pending == 1 ? " is" : "s are")} waiting",
            "A grown-up can approve completed missions in Parent Mode.",
            "info",
            "/kids"));
    }

    private static bool tryGetArray(JsonElement element, string name, out JsonElement value)
    {
        if (element.ValueKind == JsonValueKind.Object
            && element.TryGetProperty(name, out value)
            && value.ValueKind == JsonValueKind.Array)
        {
            return true;
        }

        value = default;
        return false;
    }

    private static string? getString(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object
        && element.TryGetProperty(name, out var value)
        && value.ValueKind == JsonValueKind.String
            ? value.GetString()?.Trim()
            : null;

    private static int? getInt(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object
        && element.TryGetProperty(name, out var value)
        && value.TryGetInt32(out var number)
            ? number
            : null;

    private static bool? getBoolean(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object
        && element.TryGetProperty(name, out var value)
        && value.ValueKind is JsonValueKind.True or JsonValueKind.False
            ? value.GetBoolean()
            : null;

    private static DateOnly? getDate(JsonElement element, string name)
    {
        var value = getString(element, name);
        return DateOnly.TryParse(value, out var date) ? date : null;
    }

    private static int severityRank(string severity) =>
        string.Equals(severity, "warning", StringComparison.OrdinalIgnoreCase) ? 0 : 1;
}

using System.Globalization;
using System.Text.Json;
using HouseHub.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Features.Search;

public sealed class SharedHouseholdSearchProvider(HouseHubDbContext dbContext) : ISearchProvider
{
    private const int MaxResults = 12;

    private static readonly string[] SearchableKeys =
    [
        "chores",
        "expenses",
        "inventory",
        "kids",
        "lists",
        "notes",
        "pets",
        "recipes",
        "upkeep",
        "vehicle-history",
        "warranties"
    ];

    public async Task<IReadOnlyList<SearchResult>> SearchAsync(
        string query,
        CancellationToken cancellationToken)
    {
        var term = query.Trim();
        if (term.Length < 2)
        {
            return [];
        }

        var documents = await dbContext.HouseholdDataDocuments
            .AsNoTracking()
            .Where(document => SearchableKeys.Contains(document.Key))
            .ToArrayAsync(cancellationToken);
        var candidates = new List<SearchCandidate>();

        foreach (var document in documents)
        {
            try
            {
                using var json = JsonDocument.Parse(document.JsonPayload);
                readDocument(document.Key, json.RootElement, candidates);
            }
            catch (JsonException)
            {
                // One damaged document must not prevent the rest of the household from being searched.
            }
            catch (InvalidOperationException)
            {
                // Schema drift is treated like an empty document until the owning page saves it again.
            }
        }

        return candidates
            .Where(candidate => candidate.SearchText.Contains(term, StringComparison.OrdinalIgnoreCase))
            .OrderBy(candidate => getMatchRank(candidate, term))
            .ThenBy(candidate => candidate.Title, StringComparer.OrdinalIgnoreCase)
            .Take(MaxResults)
            .Select(candidate => new SearchResult(
                candidate.Id,
                candidate.Title,
                candidate.Subtitle,
                candidate.Kind,
                candidate.Destination))
            .ToArray();
    }

    private static void readDocument(string key, JsonElement root, List<SearchCandidate> candidates)
    {
        switch (key)
        {
            case "inventory":
                readInventory(root, candidates);
                break;
            case "chores":
                readChores(root, candidates);
                break;
            case "kids":
                readKids(root, candidates);
                break;
            case "recipes":
                readRecipes(root, candidates);
                break;
            case "expenses":
                readExpenses(root, candidates);
                break;
            case "upkeep":
                readUpkeep(root, candidates);
                break;
            case "warranties":
                readWarranties(root, candidates);
                break;
            case "vehicle-history":
                readVehicleHistory(root, candidates);
                break;
            case "notes":
                readNotes(root, candidates);
                break;
            case "lists":
                readLists(root, candidates);
                break;
            case "pets":
                readPets(root, candidates);
                break;
        }
    }

    private static void readInventory(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (item, index) in enumerateArrayProperty(root, "items"))
        {
            var title = getString(item, "name");
            if (title is null)
            {
                continue;
            }

            var category = getString(item, "category") ?? "Inventory";
            var quantity = getNumberText(item, "quantity");
            var unit = getString(item, "unit");
            var stock = quantity is null ? "Stock tracked" : $"{quantity}{formatUnit(unit)} in stock";
            addCandidate(
                candidates,
                "inventory",
                getItemId(item, index),
                title,
                $"{category} · {stock}",
                "inventory",
                "/inventory",
                category,
                getString(item, "brand"),
                getString(item, "packageSize"),
                getString(item, "note"),
                getString(item, "barcode"),
                getNumberText(item, "pamaAisle"));
        }

        foreach (var (item, index) in enumerateArrayProperty(root, "shopping"))
        {
            var title = getString(item, "name");
            if (title is null)
            {
                continue;
            }

            var quantity = getNumberText(item, "quantity") ?? "1";
            var isChecked = getBoolean(item, "checked");
            addCandidate(
                candidates,
                "shopping",
                getItemId(item, index),
                title,
                isChecked ? "Shopping list · already collected" : $"Shopping list · {quantity} needed",
                "shopping",
                "/inventory?view=shopping",
                getNumberText(item, "pamaAisle"));
        }
    }

    private static void readChores(JsonElement root, List<SearchCandidate> candidates)
    {
        var people = enumerateArrayProperty(root, "people")
            .Select(pair => pair.Element)
            .Select(person => (Id: getString(person, "id"), Name: getString(person, "name")))
            .Where(person => person.Id is not null && person.Name is not null)
            .ToDictionary(person => person.Id!, person => person.Name!, StringComparer.OrdinalIgnoreCase);

        foreach (var (chore, index) in enumerateArrayProperty(root, "chores"))
        {
            var title = getString(chore, "title");
            if (title is null)
            {
                continue;
            }

            var assigneeId = getString(chore, "assigneeId");
            var assignee = assigneeId is not null && people.TryGetValue(assigneeId, out var name)
                ? name
                : "Unassigned";
            var recurrence = getString(chore, "recurrence") ?? "Household chore";
            var dueDate = getString(chore, "dueDate");
            addCandidate(
                candidates,
                "chore",
                getItemId(chore, index),
                title,
                joinParts(assignee, recurrence, formatDate(dueDate)),
                "chore",
                "/chores",
                getString(chore, "note"),
                dueDate);
        }
    }

    private static void readKids(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (kid, kidIndex) in enumerateArrayProperty(root, "kids"))
        {
            var kidName = getString(kid, "name");
            if (kidName is null)
            {
                continue;
            }

            addCandidate(
                candidates,
                "kid",
                getItemId(kid, kidIndex),
                kidName,
                joinParts("Kids profile", getString(kid, "ageLabel"), getString(kid, "rewardName")),
                "kid",
                "/kids",
                getString(kid, "rewardName"));

            foreach (var (mission, missionIndex) in enumerateArrayProperty(kid, "missions"))
            {
                var title = getString(mission, "title");
                if (title is null)
                {
                    continue;
                }

                var stars = getNumberText(mission, "stars");
                addCandidate(
                    candidates,
                    "mission",
                    $"{getItemId(kid, kidIndex)}-{getItemId(mission, missionIndex)}",
                    title,
                    $"{kidName}'s Star Quest{(stars is null ? string.Empty : $" · {stars} stars")}",
                    "mission",
                    "/kids",
                    kidName,
                    getString(mission, "status"));
            }
        }
    }

    private static void readRecipes(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (recipe, index) in enumerateArray(root))
        {
            var title = getString(recipe, "name");
            if (title is null)
            {
                continue;
            }

            var category = getString(recipe, "category") ?? "Family recipe";
            var minutes = getNumberText(recipe, "minutes");
            var missing = getStringArray(recipe, "missing");
            addCandidate(
                candidates,
                "recipe",
                getItemId(recipe, index),
                title,
                minutes is null ? category : $"{category} · {minutes} min",
                "recipe",
                "/recipes",
                string.Join(' ', missing));
        }
    }

    private static void readExpenses(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (expense, index) in enumerateArray(root))
        {
            var title = getString(expense, "description");
            if (title is null)
            {
                continue;
            }

            var category = getString(expense, "category") ?? "Household expense";
            var amount = getDecimal(expense, "amount");
            var paidBy = getString(expense, "paidBy");
            var amountLabel = amount is null ? null : $"€{amount.Value:0.00}";
            addCandidate(
                candidates,
                "expense",
                getItemId(expense, index),
                title,
                joinParts(category, amountLabel, paidBy is null ? null : $"Paid by {paidBy}"),
                "expense",
                "/expenses",
                getString(expense, "date"));
        }
    }

    private static void readUpkeep(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (task, index) in enumerateArray(root))
        {
            var title = getString(task, "name");
            if (title is null)
            {
                continue;
            }

            var area = getString(task, "area") ?? "Whole house";
            var intervalDays = getNumberText(task, "intervalDays");
            addCandidate(
                candidates,
                "upkeep",
                getItemId(task, index),
                title,
                intervalDays is null ? area : $"{area} · every {intervalDays} days",
                "upkeep",
                "/upkeep",
                getString(task, "notes"),
                getString(task, "kind"));
        }
    }

    private static void readWarranties(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (warranty, index) in enumerateArray(root))
        {
            var title = getString(warranty, "name");
            if (title is null)
            {
                continue;
            }

            var place = getString(warranty, "place") ?? "Warranty";
            var expiry = getString(warranty, "expires");
            addCandidate(
                candidates,
                "warranty",
                getItemId(warranty, index),
                title,
                joinParts(place, expiry is null ? null : $"Expires {formatDate(expiry)}"),
                "warranty",
                "/warranty",
                getString(warranty, "length"),
                string.Join(' ', getStringArray(warranty, "documents")));
        }
    }

    private static void readVehicleHistory(JsonElement root, List<SearchCandidate> candidates)
    {
        var records = root.ValueKind == JsonValueKind.Object
            ? enumerateArrayProperty(root, "history")
            : enumerateArray(root);
        if (root.ValueKind == JsonValueKind.Object
            && root.TryGetProperty("profile", out var profile)
            && profile.ValueKind == JsonValueKind.Object)
        {
            var vehicleName = getString(profile, "name");
            if (vehicleName is not null)
            {
                addCandidate(
                    candidates,
                    "vehicle",
                    "profile",
                    vehicleName,
                    joinParts(getString(profile, "registration"), getNumberText(profile, "odometerKm") is { } km ? $"{km} km" : null),
                    "vehicle",
                    "/vehicle",
                    getString(profile, "notes"));
            }
        }

        foreach (var (record, index) in records)
        {
            var title = getString(record, "what");
            if (title is null)
            {
                continue;
            }

            var place = getString(record, "place") ?? "Vehicle record";
            var date = getString(record, "date");
            var kilometres = getNumberText(record, "kilometres");
            addCandidate(
                candidates,
                "vehicle",
                getItemId(record, index),
                title,
                joinParts(place, formatDate(date), kilometres is null ? null : $"{kilometres} km"),
                "vehicle",
                "/vehicle",
                getNumberText(record, "cost"));
        }

        if (root.ValueKind == JsonValueKind.Object)
        {
            foreach (var (reminder, index) in enumerateArrayProperty(root, "reminders"))
            {
                var title = getString(reminder, "title");
                if (title is null) continue;
                addCandidate(
                    candidates,
                    "vehicle-reminder",
                    getItemId(reminder, index),
                    title,
                    joinParts("Vehicle reminder", formatDate(getString(reminder, "dueDate"))),
                    "vehicle",
                    "/vehicle",
                    getString(reminder, "notes"));
            }
        }
    }

    private static void readLists(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (list, index) in enumerateArray(root))
        {
            var name = getString(list, "name");
            if (name is null) continue;
            var listId = getItemId(list, index);
            addCandidate(candidates, "list", listId, name, "Shared to-do list", "list", "/lists");
            foreach (var (task, taskIndex) in enumerateArrayProperty(list, "tasks"))
            {
                var text = getString(task, "text");
                if (text is null) continue;
                addCandidate(candidates, "list-task", $"{listId}-{getItemId(task, taskIndex)}", text,
                    joinParts(name, getBoolean(task, "completed") ? "Completed" : "To do"), "list", "/lists");
            }
        }
    }

    private static void readNotes(JsonElement root, List<SearchCandidate> candidates)
    {
        foreach (var (note, index) in enumerateArray(root))
        {
            var text = getString(note, "text");
            if (text is null)
            {
                continue;
            }

            var title = text.Length > 76 ? $"{text[..73].TrimEnd()}…" : text;
            var author = getString(note, "author");
            var pinned = getBoolean(note, "pinned");
            addCandidate(
                candidates,
                "note",
                getItemId(note, index),
                title,
                joinParts(author is null ? "Household note" : $"Note by {author}", pinned ? "Pinned" : null),
                "note",
                "/notes",
                text);
        }
    }

    private static void readPets(JsonElement root, List<SearchCandidate> candidates)
    {
        var petNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (pet, index) in enumerateArrayProperty(root, "pets"))
        {
            var title = getString(pet, "name");
            if (title is null)
            {
                continue;
            }

            var id = getItemId(pet, index);
            petNames[id] = title;
            addCandidate(
                candidates,
                "pet",
                id,
                title,
                joinParts(getString(pet, "breed"), getString(pet, "species"), "Pet profile"),
                "pet",
                "/pet",
                getString(pet, "birthDate"));
        }

        foreach (var (record, index) in enumerateArrayProperty(root, "records"))
        {
            var title = getString(record, "title");
            if (title is null)
            {
                continue;
            }

            var petId = getString(record, "petId");
            var petName = petId is not null && petNames.TryGetValue(petId, out var name) ? name : "Family pet";
            var kind = getString(record, "kind") ?? "Health record";
            addCandidate(
                candidates,
                "pet-record",
                getItemId(record, index),
                title,
                joinParts(petName, sentenceCase(kind), formatDate(getString(record, "date"))),
                "pet",
                "/pet",
                getString(record, "provider"),
                getString(record, "notes"));
        }

        foreach (var (reminder, index) in enumerateArrayProperty(root, "reminders"))
        {
            var title = getString(reminder, "title");
            if (title is null)
            {
                continue;
            }

            var petId = getString(reminder, "petId");
            var petName = petId is not null && petNames.TryGetValue(petId, out var name) ? name : "Family pet";
            var interval = getNumberText(reminder, "intervalMonths");
            addCandidate(
                candidates,
                "pet-reminder",
                getItemId(reminder, index),
                title,
                joinParts(petName, interval is null ? null : $"Every {interval} months", formatDate(getString(reminder, "nextDueDate"))),
                "pet",
                "/pet",
                getString(reminder, "notes"));
        }
    }

    private static IEnumerable<(JsonElement Element, int Index)> enumerateArray(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array)
        {
            yield break;
        }

        var index = 0;
        foreach (var element in value.EnumerateArray())
        {
            if (element.ValueKind == JsonValueKind.Object)
            {
                yield return (element, index);
            }
            index++;
        }
    }

    private static IEnumerable<(JsonElement Element, int Index)> enumerateArrayProperty(
        JsonElement value,
        string propertyName)
    {
        if (value.ValueKind != JsonValueKind.Object
            || !value.TryGetProperty(propertyName, out var property))
        {
            return [];
        }

        return enumerateArray(property);
    }

    private static void addCandidate(
        List<SearchCandidate> candidates,
        string key,
        string itemId,
        string title,
        string subtitle,
        string kind,
        string destination,
        params string?[] searchableDetails)
    {
        var cleanTitle = title.Trim();
        if (cleanTitle.Length == 0)
        {
            return;
        }

        var cleanSubtitle = string.IsNullOrWhiteSpace(subtitle) ? "House Hub record" : subtitle.Trim();
        candidates.Add(new SearchCandidate(
            $"shared-{key}-{itemId}",
            cleanTitle,
            cleanSubtitle,
            kind,
            destination,
            string.Join(' ', new[] { cleanTitle, cleanSubtitle }.Concat(searchableDetails.Where(value => !string.IsNullOrWhiteSpace(value))))));
    }

    private static string getItemId(JsonElement item, int index) =>
        getString(item, "id") ?? index.ToString(CultureInfo.InvariantCulture);

    private static string? getString(JsonElement value, string propertyName)
    {
        if (value.ValueKind != JsonValueKind.Object
            || !value.TryGetProperty(propertyName, out var property)
            || property.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        var text = property.GetString()?.Trim();
        return string.IsNullOrWhiteSpace(text) ? null : text;
    }

    private static bool getBoolean(JsonElement value, string propertyName) =>
        value.ValueKind == JsonValueKind.Object
        && value.TryGetProperty(propertyName, out var property)
        && property.ValueKind is JsonValueKind.True or JsonValueKind.False
        && property.GetBoolean();

    private static decimal? getDecimal(JsonElement value, string propertyName) =>
        value.ValueKind == JsonValueKind.Object
        && value.TryGetProperty(propertyName, out var property)
        && property.ValueKind == JsonValueKind.Number
        && property.TryGetDecimal(out var number)
            ? number
            : null;

    private static string? getNumberText(JsonElement value, string propertyName)
    {
        var number = getDecimal(value, propertyName);
        return number?.ToString("0.##", CultureInfo.InvariantCulture);
    }

    private static IReadOnlyList<string> getStringArray(JsonElement value, string propertyName)
    {
        if (value.ValueKind != JsonValueKind.Object
            || !value.TryGetProperty(propertyName, out var property)
            || property.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        return property.EnumerateArray()
            .Where(item => item.ValueKind == JsonValueKind.String)
            .Select(item => item.GetString()?.Trim())
            .Where(item => !string.IsNullOrWhiteSpace(item))
            .Select(item => item!)
            .ToArray();
    }

    private static string formatUnit(string? unit) =>
        string.IsNullOrWhiteSpace(unit) ? string.Empty : $" {unit}";

    private static string? formatDate(string? value)
    {
        if (!DateOnly.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
        {
            return value;
        }

        return date.ToString("d MMM yyyy", CultureInfo.InvariantCulture);
    }

    private static string joinParts(params string?[] parts) =>
        string.Join(" · ", parts.Where(part => !string.IsNullOrWhiteSpace(part)).Select(part => part!.Trim()));

    private static string sentenceCase(string value) =>
        value.Length == 0 ? value : $"{char.ToUpperInvariant(value[0])}{value[1..]}";

    private static int getMatchRank(SearchCandidate candidate, string term)
    {
        if (candidate.Title.Equals(term, StringComparison.OrdinalIgnoreCase))
        {
            return 0;
        }
        if (candidate.Title.StartsWith(term, StringComparison.OrdinalIgnoreCase))
        {
            return 1;
        }
        if (candidate.Title.Contains(term, StringComparison.OrdinalIgnoreCase))
        {
            return 2;
        }
        if (candidate.Subtitle.Contains(term, StringComparison.OrdinalIgnoreCase))
        {
            return 3;
        }
        return 4;
    }

    private sealed record SearchCandidate(
        string Id,
        string Title,
        string Subtitle,
        string Kind,
        string Destination,
        string SearchText);
}

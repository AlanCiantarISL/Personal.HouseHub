namespace HouseHub.Api.Features.Search;

public sealed record SearchResult(string Id, string Title, string Subtitle, string Kind, string Destination);

public interface ISearchProvider
{
    Task<IReadOnlyList<SearchResult>> SearchAsync(string query, CancellationToken cancellationToken);
}

public interface IGlobalSearchService
{
    Task<IReadOnlyList<SearchResult>> SearchAsync(string query, CancellationToken cancellationToken);
}

public sealed class GlobalSearchService(IEnumerable<ISearchProvider> providers) : IGlobalSearchService
{
    public async Task<IReadOnlyList<SearchResult>> SearchAsync(string query, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(query))
        {
            return [];
        }

        var searches = providers.Select(provider => provider.SearchAsync(query.Trim(), cancellationToken));
        var results = await Task.WhenAll(searches);
        return results.SelectMany(result => result).Take(20).ToArray();
    }
}

public sealed class ModuleSearchProvider : ISearchProvider
{
    private static readonly SearchResult[] modules =
    [
        new("module-calendar", "Calendar", "The family's complete schedule", "module", "/calendar"),
        new("module-inventory", "Inventory", "Household stock and storage", "module", "/inventory"),
        new("module-medicine", "Medicine", "Photos, availability and instructions", "module", "/medicine"),
        new("module-chores", "Chores", "Household jobs and ownership", "module", "/chores"),
        new("module-kids", "Kids", "Profiles, chores and Star Quest", "module", "/kids"),
        new("module-pet", "Pet", "Appointments, health records and recurring care", "module", "/pet"),
        new("module-recipes", "Recipes", "Meals and ingredient availability", "module", "/recipes"),
        new("module-expenses", "Expenses", "Shared household expenses", "module", "/expenses"),
        new("module-house", "House", "Important Home Assistant signals", "module", "/house"),
        new("module-energy", "Energy", "Live household power and grid flow", "module", "/energy"),
        new("module-upkeep", "Upkeep", "Household maintenance", "module", "/upkeep"),
        new("module-warranty", "Warranty", "Coverage and supporting documents", "module", "/warranty"),
        new("module-vehicle", "Vehicle", "Dates and service records", "module", "/vehicle"),
        new("module-notes", "Notes", "Shared household notes", "module", "/notes"),
        new("module-lists", "Lists", "Shared family to-do lists and checklists", "module", "/lists"),
        new("module-settings", "Settings", "House Hub configuration", "module", "/settings")
    ];

    public Task<IReadOnlyList<SearchResult>> SearchAsync(string query, CancellationToken cancellationToken)
    {
        IReadOnlyList<SearchResult> matches = modules
            .Where(module => module.Title.Contains(query, StringComparison.OrdinalIgnoreCase)
                || module.Subtitle.Contains(query, StringComparison.OrdinalIgnoreCase))
            .ToArray();

        return Task.FromResult(matches);
    }
}

namespace HouseHub.Api.Configuration;

internal static class HouseHubDotEnvConfiguration
{
    private static readonly IReadOnlyDictionary<string, string> ConfigurationKeys =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["HOUSEHUB_PARENT_PIN"] = "ParentMode:Pin",
            ["GOOGLE_CALENDAR_CLIENT_ID"] = "GoogleCalendar:ClientId",
            ["GOOGLE_CALENDAR_CLIENT_SECRET"] = "GoogleCalendar:ClientSecret",
            ["GOOGLE_CALENDAR_REDIRECT_URI"] = "GoogleCalendar:RedirectUri"
        };

    public static void AddDevelopmentFile(
        ConfigurationManager configuration,
        string contentRootPath)
    {
        var path = Path.GetFullPath(Path.Combine(contentRootPath, "..", "..", ".env"));
        if (!File.Exists(path))
        {
            return;
        }

        var values = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in File.ReadLines(path))
        {
            var separatorIndex = line.IndexOf('=');
            if (separatorIndex <= 0)
            {
                continue;
            }

            var name = line[..separatorIndex].Trim();
            if (!ConfigurationKeys.TryGetValue(name, out var configurationKey))
            {
                continue;
            }

            var value = unquote(line[(separatorIndex + 1)..].Trim());
            if (value.Length > 0)
            {
                values[configurationKey] = value;
            }
        }

        configuration.AddInMemoryCollection(values);
    }

    private static string unquote(string value)
    {
        if (value.Length >= 2
            && ((value[0] == '"' && value[^1] == '"')
                || (value[0] == '\'' && value[^1] == '\'')))
        {
            return value[1..^1];
        }

        return value;
    }
}

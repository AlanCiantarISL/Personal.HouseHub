namespace HouseHub.Api.Features.ParentMode;

public sealed class ParentModeOptions
{
    public const string SectionName = "ParentMode";
    public string Pin { get; set; } = "";
    public int SessionMinutes { get; set; } = 60;
}

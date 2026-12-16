namespace HouseHub.Api.Features.Energy;

public static class EnergyFeatureExtensions
{
    public static IServiceCollection AddEnergyFeature(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.Configure<HomeAssistantEnergyOptions>(
            configuration.GetSection(HomeAssistantEnergyOptions.SectionName));
        services.AddScoped<IEnergyService, EnergyService>();
        return services;
    }

    public static IEndpointRouteBuilder MapEnergyEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/energy/live", async (
            IEnergyService energy,
            CancellationToken cancellationToken) =>
            TypedResults.Ok(await energy.GetLiveAsync(cancellationToken)))
            .Produces<EnergyLiveSnapshot>(StatusCodes.Status200OK);

        return endpoints;
    }
}

using HouseHub.Api.Features.ParentMode;

namespace HouseHub.Api.Features.Medicine;

public static class MedicineEndpoints
{
    private const string ParentModeHeader = "X-Parent-Mode";

    public static IEndpointRouteBuilder MapMedicineEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var medicines = endpoints.MapGroup("/medicines");

        medicines.MapGet("/", async (
            IMedicineService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetCatalogAsync(cancellationToken)));

        medicines.MapGet("/{id:guid}", async (
            Guid id,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            var medicine = await service.GetAsync(id, cancellationToken);
            return medicine is null
                ? Results.Problem("Medicine was not found.", statusCode: StatusCodes.Status404NotFound)
                : Results.Ok(medicine);
        });

        medicines.MapPost("/", async (
            SaveMedicineRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                var medicine = await service.CreateAsync(command, cancellationToken);
                return Results.Created($"/api/medicines/{medicine.Id}", medicine);
            }
            catch (MedicineValidationException exception)
            {
                return validationProblem(exception);
            }
        });

        medicines.MapPut("/{id:guid}", async (
            Guid id,
            SaveMedicineRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                return Results.Ok(await service.UpdateAsync(id, command, cancellationToken));
            }
            catch (MedicineValidationException exception)
            {
                return validationProblem(exception);
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        medicines.MapPatch("/{id:guid}/status", async (
            Guid id,
            UpdateMedicineStatusRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                return Results.Ok(await service.UpdateStatusAsync(id, command.Status, cancellationToken));
            }
            catch (MedicineValidationException exception)
            {
                return validationProblem(exception);
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        medicines.MapPatch("/{id:guid}/hidden", async (
            Guid id,
            UpdateMedicineHiddenRequest command,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode)) return parentModeRequired();
            try
            {
                return Results.Ok(await service.UpdateHiddenAsync(id, command.Hidden, cancellationToken));
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        medicines.MapDelete("/{id:guid}", async (
            Guid id,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            return await service.DeleteAsync(id, cancellationToken)
                ? Results.NoContent()
                : Results.Problem("Medicine was not found.", statusCode: StatusCodes.Status404NotFound);
        });

        medicines.MapPut("/{id:guid}/photo", async (
            Guid id,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                var medicine = await service.UpdatePhotoAsync(
                    id,
                    request.Body,
                    request.ContentType,
                    request.ContentLength,
                    cancellationToken);
                return Results.Ok(medicine);
            }
            catch (MedicineValidationException exception)
            {
                return validationProblem(exception);
            }
            catch (MedicinePhotoTooLargeException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status413PayloadTooLarge);
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        medicines.MapDelete("/{id:guid}/photo", async (
            Guid id,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                return Results.Ok(await service.DeletePhotoAsync(id, cancellationToken));
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        medicines.MapPut("/{id:guid}/prescription", async (
            Guid id,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                return Results.Ok(await service.UpdatePrescriptionAsync(
                    id,
                    request.Body,
                    request.ContentType,
                    request.ContentLength,
                    cancellationToken));
            }
            catch (MedicineValidationException exception)
            {
                return validationProblem(exception);
            }
            catch (MedicinePrescriptionTooLargeException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status413PayloadTooLarge);
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        medicines.MapDelete("/{id:guid}/prescription", async (
            Guid id,
            HttpRequest request,
            IParentModeService parentMode,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                return Results.Ok(await service.DeletePrescriptionAsync(id, cancellationToken));
            }
            catch (MedicineNotFoundException exception)
            {
                return notFound(exception);
            }
        });

        return endpoints;
    }

    private static bool hasParentMode(HttpRequest request, IParentModeService parentMode) =>
        request.Headers.TryGetValue(ParentModeHeader, out var token)
        && token.Count == 1
        && parentMode.ValidateAndTouch(token.ToString()) is not null;

    private static IResult parentModeRequired() =>
        Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);

    private static IResult notFound(MedicineNotFoundException exception) =>
        Results.Problem(exception.Message, statusCode: StatusCodes.Status404NotFound);

    private static IResult validationProblem(MedicineValidationException exception) =>
        Results.ValidationProblem(exception.Errors.ToDictionary(error => error.Key, error => error.Value));
}

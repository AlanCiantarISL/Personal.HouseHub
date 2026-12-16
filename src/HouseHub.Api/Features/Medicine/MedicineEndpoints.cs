namespace HouseHub.Api.Features.Medicine;

public static class MedicineEndpoints
{
    public static IEndpointRouteBuilder MapMedicineEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/medicines/summary", MedicineOverview.GetAsync);
        var medicines = endpoints.MapGroup("/medicines")
            .AddEndpointFilter(MedicineAccess.RequireParent);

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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
            return await service.DeleteAsync(id, cancellationToken)
                ? Results.NoContent()
                : Results.Problem("Medicine was not found.", statusCode: StatusCodes.Status404NotFound);
        });

        medicines.MapPut("/{id:guid}/photo", async (
            Guid id,
            HttpRequest request,
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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
            IMedicineService service,
            CancellationToken cancellationToken) =>
        {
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

    private static IResult notFound(MedicineNotFoundException exception) =>
        Results.Problem(exception.Message, statusCode: StatusCodes.Status404NotFound);

    private static IResult validationProblem(MedicineValidationException exception) =>
        Results.ValidationProblem(exception.Errors.ToDictionary(error => error.Key, error => error.Value));
}

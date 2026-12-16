using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using HouseHub.Api.Features.Search;
using Microsoft.EntityFrameworkCore;
using MedicineEntity = HouseHub.Api.Data.Entities.Medicine;

namespace HouseHub.Api.Features.Medicine;

public sealed class MedicineSearchProvider(HouseHubDbContext dbContext) : ISearchProvider
{
    public async Task<IReadOnlyList<SearchResult>> SearchAsync(
        string query,
        CancellationToken cancellationToken)
    {
        var term = query.Trim();
        if (term.Length < 2)
        {
            return [];
        }

        var pattern = $"%{term}%";
        var medicines = await dbContext.Medicines
            .AsNoTracking()
            .Where(medicine => EF.Functions.Like(medicine.Name, pattern)
                || medicine.StrengthOrForm != null && EF.Functions.Like(medicine.StrengthOrForm, pattern)
                || medicine.Category != null && EF.Functions.Like(medicine.Category, pattern)
                || medicine.PrescribedFor != null && EF.Functions.Like(medicine.PrescribedFor, pattern)
                || medicine.StorageLocation != null && EF.Functions.Like(medicine.StorageLocation, pattern)
                || medicine.Barcode != null && EF.Functions.Like(medicine.Barcode, pattern))
            .OrderBy(medicine => medicine.Name)
            .Take(10)
            .ToArrayAsync(cancellationToken);

        return medicines.Select(medicine => new SearchResult(
            $"medicine-{medicine.Id:N}",
            medicine.Name,
            getSubtitle(medicine),
            "medicine",
            $"/medicine?medicine={medicine.Id:D}"))
            .ToArray();
    }

    private static string getSubtitle(MedicineEntity medicine)
    {
        var status = medicine.Status switch
        {
            MedicineStatus.InStock => "In stock",
            MedicineStatus.Low => "Low",
            _ => "Finished"
        };
        var recipient = string.IsNullOrWhiteSpace(medicine.PrescribedFor)
            ? "General household"
            : medicine.PrescribedFor;
        return $"{status} · {recipient}";
    }
}

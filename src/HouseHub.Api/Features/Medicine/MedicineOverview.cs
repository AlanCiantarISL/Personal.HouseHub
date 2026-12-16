using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Features.Medicine;

// The unlocked catalogue is never reused as dashboard data, even temporarily.
public sealed record MedicineOverview(int TotalCount, int ReviewCount, int DateCount, int StockCount)
{
    internal static async Task<MedicineOverview> GetAsync(
        HouseHubDbContext db, TimeProvider time, CancellationToken token)
    {
        var cutoff = DateOnly.FromDateTime(time.GetLocalNow().DateTime).AddDays(30);
        var rows = await db.Medicines.AsNoTracking().Where(m => !m.IsHidden)
            .Select(m => new
            {
                Stock = m.Status == MedicineStatus.Low || m.Status == MedicineStatus.Finished,
                Date = m.Status != MedicineStatus.Finished &&
                    (m.ManufacturerExpiryDate <= cutoff || m.DiscardAfterDate <= cutoff)
            })
            .ToArrayAsync(token);
        return new(rows.Length, rows.Count(r => r.Date || r.Stock), rows.Count(r => r.Date), rows.Count(r => r.Stock));
    }
}

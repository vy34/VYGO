using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed partial class SupplierService(
    VygoDbContext db,
    TimeProvider clock,
    VYGO.Api.Features.Onboarding.Contracts.IOnboardingService onboarding,
    VYGO.Api.Features.Catalog.Contracts.ICatalogImageProcessor images,
    VYGO.Api.Features.Catalog.Contracts.IProductExperienceService assets,
    VYGO.Api.Features.Assistant.Services.ContentTranslationSignal translations
) : ISupplierService
{
    private IQueryable<SellerProfile> PublicProfiles =>
        db.SellerProfiles.AsNoTracking().Where(x => x.Status == SellerProfileStatus.Published);

    private static IQueryable<SellerProfile> WithDetails(IQueryable<SellerProfile> query) =>
        query
            .Include(x => x.Categories)
                .ThenInclude(x => x.Category)
            .Include(x => x.Markets)
                .ThenInclude(x => x.Market)
            .AsSplitQuery();
}

namespace VYGO.Api.Features.Suppliers.Contracts;

public interface ISupplierTranslationService
{
    Task<SupplierResponse> TranslateAsync(SupplierResponse profile, CancellationToken cancellationToken);
}

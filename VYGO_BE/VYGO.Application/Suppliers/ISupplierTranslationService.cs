namespace VYGO.Application.Suppliers;

public interface ISupplierTranslationService
{
    Task<SupplierResponse> TranslateAsync(SupplierResponse profile, CancellationToken cancellationToken);
}

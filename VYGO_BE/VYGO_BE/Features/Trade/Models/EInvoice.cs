namespace VYGO.Api.Features.Trade.Models;

// Historical storage retained after invoice workflow retirement. No active preparation service.
public sealed class EInvoiceProfile
{
    public Guid OrganizationId { get; set; }
    public string LegalName { get; set; } = "";
    public string TaxCode { get; set; } = "";
    public string Address { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

// Preparing this record never issues a tax invoice or changes sales/payment state.
public sealed class EInvoiceDraft
{
    public Guid DocumentId { get; set; }
    public string SourceVersion { get; set; } = "";
    public string ProfileVersion { get; set; } = "";
    public string PayloadJson { get; set; } = "";
    public Guid UpdatedBy { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

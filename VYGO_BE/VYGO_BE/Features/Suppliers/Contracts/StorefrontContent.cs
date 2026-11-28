using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Suppliers.Contracts;

// Public storefront content only. Legal originals stay in the private verification workflow.
public sealed class StorefrontContent
{
    public bool OnboardingContactPrefilled { get; set; }
    public bool OnboardingLegalPrefilled { get; set; }

    [Required(AllowEmptyStrings = true), StringLength(160)]
    public string Tagline { get; init; } = "";

    [Required, RegularExpression("^(forest|harvest|sage)$")]
    public string Theme { get; init; } = "forest";

    [StringLength(500000)]
    public string? CoverDataUrl { get; set; }
    public Guid? VideoAssetId { get; init; }

    [StringLength(500)]
    public string? YoutubeUrl { get; set; }

    [Required, MaxLength(6)]
    public StorefrontPhoto[] Gallery { get; init; } = [];

    [Range(1800, 2100)]
    public int? FoundedYear { get; set; }

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string Address { get; set; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string ContactName { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(100)]
    public string Phone { get; init; } = "";

    [StringLength(320), EmailAddress]
    public string? Email { get; set; }

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string Website { get; set; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string WorkingHours { get; init; } = "";

    [Range(typeof(decimal), "0.001", "1000000000")]
    public decimal? GrowingAreaHectares { get; init; }

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string GrowingRegions { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string HarvestCalendar { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string Facilities { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string Packaging { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string LeadTime { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string Delivery { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string Payment { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string Returns { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string Samples { get; init; } = "";
    public bool OffersInvoice { get; init; }
    public bool OffersContract { get; init; }

    [Required(AllowEmptyStrings = true), StringLength(30), RegularExpression("^[0-9-]*$")]
    public string TaxId { get; set; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string LegalForm { get; set; } = "";

    [Required(AllowEmptyStrings = true), RegularExpression("^(|producer|cooperative|trader|producer-trader)$")]
    public string BusinessRole { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string ContactTitle { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string Languages { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string ExportMarkets { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string CustomerSegments { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string MinimumOrder { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string VideoContext { get; init; } = "";

    [Required, MaxLength(16)]
    public StorefrontCapacity[] Capacities { get; init; } = [];

    [Required, MaxLength(6)]
    public StorefrontExperience[] Experiences { get; init; } = [];

    [Required, MaxLength(8)]
    public StorefrontQualityReport[] QualityReports { get; init; } = [];
}

public sealed class StorefrontPhoto
{
    [Required, StringLength(500000)]
    public string DataUrl { get; set; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string Caption { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string Location { get; init; } = "";
    public DateOnly? TakenOn { get; init; }
}

public sealed class StorefrontCapacity
{
    [Required, StringLength(200)]
    public string ProductGroup { get; init; } = "";

    [Range(typeof(decimal), "0.001", "1000000000")]
    public decimal MonthlyTons { get; init; }

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string Season { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(500)]
    public string LeadTime { get; init; } = "";
}

public sealed class StorefrontExperience
{
    [Required, StringLength(200)]
    public string Title { get; init; } = "";

    [Required, StringLength(1000)]
    public string Description { get; init; } = "";

    [Required(AllowEmptyStrings = true), StringLength(200)]
    public string Market { get; init; } = "";
    public DateOnly? DeliveredOn { get; init; }

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string EvidenceUrl { get; init; } = "";
}

public sealed class StorefrontQualityReport
{
    [Required, StringLength(200)]
    public string Name { get; init; } = "";

    [Required, StringLength(200)]
    public string Laboratory { get; init; } = "";

    [Required, StringLength(500)]
    public string Scope { get; init; } = "";
    public DateOnly? TestedOn { get; init; }

    [Required(AllowEmptyStrings = true), StringLength(1000)]
    public string ReportUrl { get; init; } = "";
    public Guid? AssetId { get; init; }

    [StringLength(255)]
    public string FileName { get; init; } = "";
}

public sealed record StorefrontCertificate(
    string Name,
    string Number,
    string Issuer,
    string Scope,
    string Expiry,
    bool NoExpiry,
    DateTimeOffset? CheckedAt = null,
    DateTimeOffset? ValidUntil = null
);

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record SalesColumnFilters(
    string? Number = null,
    string? Partner = null,
    string? Destination = null,
    string? PurchaseItem = null,
    string? PurchaseUnit = null,
    string? PurchaseCurrency = null,
    int PurchaseMonths = 0
);

public sealed record MarketplaceOrderColumnFilters(string? Number = null, string? Seller = null, string? Buyer = null);

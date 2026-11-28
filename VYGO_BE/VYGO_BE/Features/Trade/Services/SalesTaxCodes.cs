namespace VYGO.Api.Features.Trade.Services;

internal static class SalesTaxCodes
{
    public static bool Matches(string code, string treatment, decimal rate) =>
        code switch
        {
            "" => true, // Existing documents and integrations may omit the catalogue code.
            "00" => treatment == "Rate" && rate == 0,
            "05" => treatment == "Rate" && rate == 5,
            "08" => treatment == "Rate" && rate == 8,
            "10" => treatment == "Rate" && rate == 10,
            "KT" => treatment == "Exempt" && rate == 0,
            "NK" or "NK05" or "NK08" or "NK10" => treatment == "NotDeclared" && rate == 0,
            _ => false,
        };
}

namespace VYGO.Api.Features.Trade.Services;

internal static class TradeReportingPeriod
{
    public static DateTimeOffset StartOfMonths(DateTimeOffset now, int months)
    {
        var zone = PaymentScheduleCalculator.Zone(null);
        var localNow = TimeZoneInfo.ConvertTime(now, zone);
        var start = new DateTime(localNow.Year, localNow.Month, 1).AddMonths(1 - months);
        return new DateTimeOffset(start, zone.GetUtcOffset(start));
    }
}

using System.Text.Json;
using VYGO.Api.Features.Onboarding.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class L3ScopePolicyTests
{
    [Theory]
    [InlineData("coffee", "DE", "coffee", "DE", true)]
    [InlineData("coffee", "DE", "coffee", "EU", true)]
    [InlineData("coffee", "DE", "fruit", "DE", false)]
    [InlineData("coffee", "DE", "coffee", "JP", false)]
    [InlineData("coffee", "VN", "coffee", "VN", true)]
    [InlineData("coffee", "VN", "coffee", "EU", false)]
    [InlineData("coffee", "JP", "coffee", "EU", false)]
    [InlineData("coffee", "DE", "coffee", "Hamburg port", false)]
    [InlineData("coffee", "DE", "coffee", "", false)]
    public void MatchingRequiresReviewedCategoryAndDestination(
        string category,
        string country,
        string requested,
        string destination,
        bool expected
    )
    {
        var snapshot = JsonSerializer.Serialize(new { l3Category = category, l3Country = country });
        Assert.Equal(expected, L3ScopePolicy.Matches(snapshot, [requested], destination));
    }

    [Fact]
    public void HistoricalProseDoesNotEstablishScope()
    {
        Assert.False(L3ScopePolicy.Matches("{\"l3Scope\":\"Coffee exports to Germany\"}", ["coffee"], "DE"));
    }
}

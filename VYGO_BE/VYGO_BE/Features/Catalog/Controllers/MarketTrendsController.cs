using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Controllers;

/// <summary>Public market pulse shown on the home page before sign-in.</summary>
[ApiController, Route("api/v1/market-trends"), AllowAnonymous]
public sealed class MarketTrendsController(IMarketTrendService trends) : ControllerBase
{
    [HttpGet]
    [ResponseCache(Duration = 300, Location = ResponseCacheLocation.Any)]
    public async Task<ActionResult<MarketTrendsResponse>> Get(CancellationToken ct) =>
        Ok(await trends.GetAsync(ct));
}

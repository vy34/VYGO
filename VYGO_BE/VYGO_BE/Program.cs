using System.Diagnostics;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.OpenApi.Models;
using VYGO.Api.Features.Auth.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Realtime;
using VYGO.Api.Shared;

var bootstrapAdmin = args.Contains("--bootstrap-admin", StringComparer.Ordinal);
var importSuppliers = args.Contains("--import-suppliers", StringComparer.Ordinal);
var grantL3 = args.Contains("--grant-l3-permission", StringComparer.Ordinal);
var seedMarketplace = args.Contains("--seed-marketplace", StringComparer.Ordinal);
var builder = WebApplication.CreateBuilder(
    args.Where(argument =>
            argument
                is not ("--bootstrap-admin" or "--import-suppliers" or "--grant-l3-permission" or "--seed-marketplace")
        )
        .ToArray()
);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition(
        "Bearer",
        new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
        }
    );
    options.AddSecurityRequirement(
        new OpenApiSecurityRequirement
        {
            [
                new OpenApiSecurityScheme
                {
                    Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" },
                }
            ] = [],
        }
    );
});
builder.Services.AddProblemDetails(options =>
    options.CustomizeProblemDetails = context =>
        context.ProblemDetails.Extensions["traceId"] = Activity.Current?.Id ?? context.HttpContext.TraceIdentifier
);
builder.Services.AddBackendServices(builder.Configuration, builder.Environment);
builder.Services.AddSessionAuthentication(builder.Configuration, builder.Environment);
builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 8192;
    options.AddFilter<ChatSessionFilter>();
});
builder.Services.AddSingleton<IUserIdProvider, ChatUserIdProvider>();
builder.Services.AddSingleton<ChatConnections>();
builder.Services.AddScoped<ISupplierChatRealtime, SupplierChatRealtime>();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "vygo.csrf";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
        ? CookieSecurePolicy.SameAsRequest
        : CookieSecurePolicy.Always;
});
builder.Services.Configure<ApiBehaviorOptions>(options =>
    options.InvalidModelStateResponseFactory = context =>
    {
        var problem = new ValidationProblemDetails(context.ModelState) { Status = 400, Title = "VALIDATION_FAILED" };
        problem.Extensions["errorCode"] = "VALIDATION_FAILED";
        problem.Extensions["traceId"] = context.HttpContext.TraceIdentifier;
        return new BadRequestObjectResult(problem);
    }
);
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddPolicy(
        "l3",
        context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 100,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                    AutoReplenishment = true,
                }
            )
    );
    options.AddPolicy(
        "l3-upload",
        context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 10,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                    AutoReplenishment = true,
                }
            )
    );
    options.AddPolicy(
        "translation",
        context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 20,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                    AutoReplenishment = true,
                }
            )
    );
    // Limit translation requests per client.
    options.AddPolicy(
        "assistant",
        context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = Math.Clamp(
                        builder.Configuration.GetValue("Assistant:RateLimitPerMinute", 20),
                        1,
                        600
                    ),
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                    AutoReplenishment = true,
                }
            )
    );
    options.AddPolicy(
        "auth",
        context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = Math.Clamp(builder.Configuration.GetValue("Auth:RateLimitPermitLimit", 60), 1, 1000),
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                    AutoReplenishment = true,
                }
            )
    );
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.Headers.RetryAfter = "60";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new ProblemDetails
            {
                Status = 429,
                Title = "RATE_LIMITED",
                Extensions = { ["errorCode"] = "RATE_LIMITED", ["traceId"] = context.HttpContext.TraceIdentifier },
            },
            cancellationToken
        );
    };
});

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options =>
    options.AddPolicy(
        "Frontend",
        policy =>
        {
            if (allowedOrigins.Length > 0)
                policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials();
        }
    )
);

var app = builder.Build();
if (grantL3)
{
    if (bootstrapAdmin || importSuppliers)
        throw new InvalidOperationException("Run provisioning commands separately.");
    await VYGO.Api.Features.Onboarding.Services.L3PermissionProvisioner.RunAsync(app.Services, app.Configuration);
    app.Logger.LogInformation("L3 permission updated. No server started.");
    return;
}
if (seedMarketplace)
{
    if (!app.Environment.IsDevelopment())
        throw new InvalidOperationException("Marketplace seed is available only in Development.");
    if (bootstrapAdmin || importSuppliers)
        throw new InvalidOperationException("Run provisioning commands separately.");
    var seedPassword = app.Configuration["MarketplaceSeed:Password"];
    if (string.IsNullOrWhiteSpace(seedPassword))
        throw new InvalidOperationException(
            "Set MarketplaceSeed:Password (e.g. env MarketplaceSeed__Password) for the seeded accounts."
        );
    var mediaRoot = Path.Combine(
        Path.GetFullPath(
            app.Configuration["Documents:StoragePath"]
                ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
        ),
        "catalog-media"
    );
    var seedPath = Path.Combine(app.Environment.ContentRootPath, "Data", "marketplace-seed", "marketplace-seed.json");
    var seeded = await VYGO.Api.Features.Suppliers.Services.MarketplaceSeeder.SeedAsync(
        app.Services,
        seedPath,
        seedPassword,
        mediaRoot
    );
    app.Logger.LogInformation(
        "Marketplace seed: {Sellers} sellers, {Products} products, {Buyers} buyers added; {Skipped} existing accounts kept; {Logos} logos, {Prices} prices and {Levels} demo trust levels filled.",
        seeded.Sellers,
        seeded.Products,
        seeded.Buyers,
        seeded.Skipped.Count,
        seeded.LogosAdded,
        seeded.PricesAdded,
        seeded.LevelsGranted
    );
    foreach (var conflict in seeded.Conflicts)
        app.Logger.LogWarning("Skipped {Company}: name/tax ID conflict or profile not found.", conflict);
    var trades = await VYGO.Api.Features.Suppliers.Services.MarketplaceTradeSeeder.SeedAsync(
        app.Services,
        await VYGO.Api.Features.Suppliers.Services.MarketplaceSeeder.LoadAsync(seedPath),
        DateTimeOffset.UtcNow
    );
    if (trades.Skipped)
        app.Logger.LogInformation(
            "Purchase history skipped: seeded buyers already have RFQs or sales documents; {Fees} older commission fees recorded as received.",
            trades.FeesSettled
        );
    else
        app.Logger.LogInformation(
            "Purchase history: {Orders} orders ({Completed} completed, {InProgress} in progress, {Cancelled} cancelled, {Declined} declined), {Documents} sales documents, {Policies} commission policies, completed value {Value:N0} VND. No server started.",
            trades.Orders,
            trades.Completed,
            trades.InProgress,
            trades.Cancelled,
            trades.Declined,
            trades.Documents,
            trades.Policies,
            trades.CompletedValue
        );
    return;
}
if (importSuppliers)
{
    if (!app.Environment.IsDevelopment())
        throw new InvalidOperationException("Supplier catalogue import is available only in Development.");
    if (bootstrapAdmin)
        throw new InvalidOperationException("Run provisioning commands separately.");
    var result = await VYGO.Api.Features.Suppliers.Services.SupplierCatalogImporter.ImportAsync(
        app.Services,
        Path.Combine(app.Environment.ContentRootPath, "Data", "supplier-catalog.json")
    );
    app.Logger.LogInformation(
        "Supplier import: {Suppliers} suppliers, {Products} products added. No server started.",
        result.Suppliers,
        result.Products
    );
    return;
}
if (bootstrapAdmin)
{
    await AdminProvisioner.ProvisionAsync(app.Services, app.Configuration);
    app.Logger.LogInformation("Admin account created. No server started.");
    return;
}
app.UseForwardedHeaders(new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedProto });
app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseCors("Frontend");
app.UseRateLimiter();
app.UseAuthentication();
app.Use(
    async (context, next) =>
    {
        if (
            builder.Configuration.GetValue("Auth:RequireConfirmedEmail", false)
            && context.User.Identity?.IsAuthenticated == true
            && !context.User.HasClaim("email_confirmed", "true")
            && !context.Request.Path.StartsWithSegments("/api/v1/auth")
        )
        {
            context.Response.StatusCode = 403;
            await context.Response.WriteAsJsonAsync(new { errorCode = "EMAIL_NOT_CONFIRMED" });
            return;
        }
        await next();
    }
);
app.UseAuthorization();
app.MapControllers();
app.MapHub<SupplierChatHub>("/api/v1/chat/hub", options => options.CloseOnAuthenticationExpiration = true);
app.MapHub<VYGO.Api.Features.Banking.Realtime.BankPaymentsHub>(
    "/api/v1/banking/hub",
    options => options.CloseOnAuthenticationExpiration = true
);
app.MapHealthChecks(
    "/health/live",
    new HealthCheckOptions { Predicate = _ => false, ResponseWriter = WriteHealthResponse }
);
app.MapHealthChecks(
    "/health/ready",
    new HealthCheckOptions
    {
        Predicate = registration => registration.Tags.Contains("ready"),
        ResponseWriter = WriteHealthResponse,
    }
);

app.MapFallbackToFile("{*path:nonfile:regex(^(?!(api|health)(/|$)).*$)}", "index.html");
app.Run();

static Task WriteHealthResponse(HttpContext context, Microsoft.Extensions.Diagnostics.HealthChecks.HealthReport report)
{
    return context.Response.WriteAsJsonAsync(
        new
        {
            status = report.Status.ToString().ToLowerInvariant(),
            service = "VYGO.Api",
            checkedAt = DateTimeOffset.UtcNow,
            traceId = Activity.Current?.Id ?? context.TraceIdentifier,
            checks = report.Entries.ToDictionary(
                entry => entry.Key,
                entry => entry.Value.Status.ToString().ToLowerInvariant()
            ),
        },
        cancellationToken: context.RequestAborted
    );
}

public partial class Program { }

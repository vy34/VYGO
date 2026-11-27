using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.Swagger;
using Xunit;

namespace VYGO.Tests;

// Swagger must be generated without connecting to or changing an application database.
public sealed class SwaggerTests
{
    private static WebApplicationFactory<Program> Factory() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.ConfigureLogging(logging => logging.ClearProviders());
            builder.ConfigureAppConfiguration(
                (_, config) =>
                    config.AddInMemoryCollection(
                        new Dictionary<string, string?>
                        {
                            ["ConnectionStrings:ConnectionString"] =
                                "Server=127.0.0.1;Database=VYGO_Swagger_NoConnection;Integrated Security=true;Encrypt=true;TrustServerCertificate=true",
                            ["Jwt:SigningKey"] = "swagger-test-signing-key-not-for-production-1234567890",
                        }
                    )
            );
        });

    [Fact]
    public void Definition_GeneratesAllUploadEndpoints_WithBinaryFileSchemas()
    {
        using var factory = Factory();
        var document = factory.Services.GetRequiredService<ISwaggerProvider>().GetSwagger("v1");
        foreach (var path in new[] { "/api/v1/rfqs/{id}/files", "/api/v1/sales/documents/{id}/files" })
        {
            var upload = document.Paths[path].Operations[OperationType.Post];
            var schema = upload.RequestBody.Content["multipart/form-data"].Schema;
            Assert.Equal("string", schema.Properties["file"].Type);
            Assert.Equal("binary", schema.Properties["file"].Format);
            Assert.DoesNotContain(upload.Parameters, p => p.Name == "file");
        }
        var sales = document.Paths["/api/v1/sales/documents/{id}/files"].Operations[OperationType.Post];
        Assert.Equal("boolean", sales.RequestBody.Content["multipart/form-data"].Schema.Properties["shared"].Type);
        Assert.Contains("/api/v1/rfqs/drafts", document.Paths.Keys);
        Assert.Contains("/api/v1/rfqs/{id}/draft", document.Paths.Keys);
    }

    [Fact]
    public async Task SwaggerJson_AndUi_LoadSuccessfully()
    {
        using var factory = Factory();
        using var client = factory.CreateClient();
        var response = await client.GetAsync("/swagger/v1/swagger.json");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.StartsWith("3.", json.RootElement.GetProperty("openapi").GetString());
        Assert.True(json.RootElement.GetProperty("paths").TryGetProperty("/api/v1/sales/documents", out _));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/swagger/index.html")).StatusCode);
    }
}

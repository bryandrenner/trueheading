using System.Net;

namespace B2cStarterRepo.Api.Image.Tests;

/// <summary>
/// The API's image, run as the platform runs it. Behavior that doesn't depend
/// on the image is covered by the component tests, in <c>apps/api-tests</c>.
/// </summary>
public sealed class ApiImageTests(ApiContainerFixture api) : IClassFixture<ApiContainerFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // The load balancer's health check, which gates each rollout.
    [Fact]
    public async Task Health_ReportsHealthy()
    {
        using var client = api.CreateHttpClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Processes_RunAsANonRootUser()
    {
        var users = await api.ProcessUsersAsync(CancellationToken);

        Assert.NotEmpty(users);
        Assert.DoesNotContain(users, user => user is "root" or "0");
    }

    // The image sets no environment, so ASP.NET Core runs it as Production,
    // which sends HSTS.
    [Fact]
    public async Task Response_OutsideDevelopment_SendsStrictTransportSecurity()
    {
        using var client = api.CreateHttpClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            Assert.Single(response.Headers.GetValues("Strict-Transport-Security"))
        );
    }
}

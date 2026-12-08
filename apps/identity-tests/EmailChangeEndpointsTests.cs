using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using B2cStarter.Identity.ChangeEmail;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// What the email change endpoints answer before they reach the database: what they
/// refuse at the boundary. Changing the email itself needs the database, so it's covered
/// in <c>apps/identity-database-tests</c>.
/// </summary>
public sealed class EmailChangeEndpointsTests(IdentityFactory factory)
    : IClassFixture<IdentityFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // The page can't follow a redirect to sign in from a script, so it's told instead.
    [Theory]
    [InlineData(EmailChangeEndpoints.RequestPath, """{ "email": "new@example.test" }""")]
    [InlineData(EmailChangeEndpoints.CodePath, """{ "code": "123456" }""")]
    public async Task Request_WhenSignedOut_IsASignedOutProblem(string path, string body)
    {
        using var client = factory.CreateClient();
        using var content = new StringContent(body, Encoding.UTF8, "application/json");

        using var response = await client.PostAsync(path, content, CancellationToken);

        await AssertSignedOutAsync(response);
    }

    [Fact]
    public async Task CurrentEmail_WhenSignedOut_IsASignedOutProblem()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(
            EmailChangeEndpoints.CurrentEmailPath,
            CancellationToken
        );

        await AssertSignedOutAsync(response);
    }

    // As signing in's endpoints do, so that another site's form can't make a signed-in
    // browser ask for, or make, a change.
    [Theory]
    [InlineData(EmailChangeEndpoints.RequestPath)]
    [InlineData(EmailChangeEndpoints.CodePath)]
    public async Task Request_WithABodyThatIsntJson_IsNotHandled(string path)
    {
        using var client = factory.CreateClient();
        using var content = new StringContent(
            """{ "code": "123456" }""",
            Encoding.UTF8,
            "text/plain"
        );

        using var response = await client.PostAsync(path, content, CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private static async Task AssertSignedOutAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("signedOut", problem.GetProperty("code").GetString());
    }
}

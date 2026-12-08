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

    // The link works in any browser, and the status in the one that asked, whether or not
    // it's signed in, so neither asks to sign in. Without the cookie, the status has expired.
    [Fact]
    public async Task Status_WithoutTheBrowserBindingCookie_HasExpired()
    {
        using var client = factory.CreateClient();
        using var content = new StringContent("{}", Encoding.UTF8, "application/json");

        using var response = await client.PostAsync(
            EmailChangeEndpoints.StatusPath,
            content,
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("emailChangeExpired", problem.GetProperty("code").GetString());
    }

    // As signing in's endpoints do, so that another site's form can't make a signed-in
    // browser ask for, or make, a change, or go on to a client's request.
    [Theory]
    [InlineData(EmailChangeEndpoints.RequestPath)]
    [InlineData(EmailChangeEndpoints.CodePath)]
    [InlineData(EmailChangeEndpoints.LinkPath)]
    [InlineData(EmailChangeEndpoints.LinkEmailPath)]
    [InlineData(EmailChangeEndpoints.StatusPath)]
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

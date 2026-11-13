using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using B2cStarter.Identity.SignIn;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// What the sign-in endpoints answer before they reach the database: what they refuse
/// at the boundary. Signing in itself needs the database, so it's covered in
/// <c>apps/identity-database-tests</c>.
/// </summary>
public sealed class EmailSignInEndpointsTests(IdentityFactory factory)
    : IClassFixture<IdentityFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("""{}""")]
    [InlineData("""{ "email": "not an email" }""")]
    [InlineData("""{ "email": "Ada <ada@example.test>" }""")]
    public async Task Request_WithoutAnEmailAddress_IsAValidationProblem(string body)
    {
        using var response = await PostJsonAsync(EmailSignInEndpoints.RequestPath, body);

        var problem = await ProblemAsync(response, HttpStatusCode.BadRequest, "badRequest");
        Assert.True(problem.GetProperty("errors").TryGetProperty("email", out _));
    }

    [Theory]
    [InlineData("""{}""")]
    [InlineData("""{ "code": "12345" }""")]
    [InlineData("""{ "code": "abcdef" }""")]
    public async Task Code_ThatIsntSixDigits_IsAValidationProblem(string body)
    {
        using var response = await PostJsonAsync(EmailSignInEndpoints.CodePath, body);

        var problem = await ProblemAsync(response, HttpStatusCode.BadRequest, "badRequest");
        Assert.True(problem.GetProperty("errors").TryGetProperty("code", out _));
    }

    // Since only the browser that asked for a code holds the cookie that it needs.
    [Fact]
    public async Task Code_FromABrowserThatDidntAskForIt_HasExpired()
    {
        using var response = await PostJsonAsync(
            EmailSignInEndpoints.CodePath,
            """{ "code": "123456" }"""
        );

        await ProblemAsync(response, HttpStatusCode.BadRequest, "signInExpired");
    }

    [Theory]
    [InlineData(EmailSignInEndpoints.LinkPath)]
    [InlineData(EmailSignInEndpoints.LinkEmailPath)]
    public async Task Link_WithoutItsToken_IsAValidationProblem(string path)
    {
        using var response = await PostJsonAsync(path, """{}""");

        var problem = await ProblemAsync(response, HttpStatusCode.BadRequest, "badRequest");
        Assert.True(problem.GetProperty("errors").TryGetProperty("token", out _));
    }

    // A form on another site can send this type, and can't send JSON, so refusing it
    // keeps another site from making a visitor's browser sign in. Routing passes over an
    // endpoint that takes only JSON, so the request goes to what serves the rest of the
    // prefix, which answers 404.
    [Theory]
    [InlineData(EmailSignInEndpoints.RequestPath)]
    [InlineData(EmailSignInEndpoints.CodePath)]
    [InlineData(EmailSignInEndpoints.LinkPath)]
    public async Task Request_WithABodyThatIsntJson_IsNotHandled(string path)
    {
        using var client = factory.CreateClient();
        using var content = new StringContent(
            """{ "token": "a-token" }""",
            Encoding.UTF8,
            "text/plain"
        );

        using var response = await client.PostAsync(path, content, CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // Rather than the sign-in UI, which gets every other path.
    [Fact]
    public async Task UnknownApiRoute_GetsNotFound()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/api/nothing", CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/connect/authorize?client_id=web-client")]
    public void IsLocalUrl_AcceptsAPathOnThisHost(string url)
    {
        Assert.True(EmailSignInEndpoints.IsLocalUrl(url));
    }

    [Theory]
    [InlineData("")]
    [InlineData("https://attacker.example.test/")]
    [InlineData("//attacker.example.test/")]
    [InlineData("/\\attacker.example.test/")]
    [InlineData("connect/authorize")]
    [InlineData("/connect\r\nLocation: https://attacker.example.test/")]
    public void IsLocalUrl_RefusesAnythingThatCouldLeaveThisHost(string url)
    {
        Assert.False(EmailSignInEndpoints.IsLocalUrl(url));
    }

    private async Task<HttpResponseMessage> PostJsonAsync(string path, string json)
    {
        using var client = factory.CreateClient();
        using var content = new StringContent(json, Encoding.UTF8, "application/json");

        return await client.PostAsync(path, content, CancellationToken);
    }

    private static async Task<JsonElement> ProblemAsync(
        HttpResponseMessage response,
        HttpStatusCode status,
        string code
    )
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());

        return problem;
    }
}

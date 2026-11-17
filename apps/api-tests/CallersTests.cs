using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Who's calling: its logic, called directly, and its response, through the API.
/// </summary>
public sealed class CallersTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public void Get_SaysWhoTheAccessTokenIsAbout()
    {
        var caller = new ClaimsPrincipal(
            new ClaimsIdentity(
                [new Claim("sub", TestTokens.Subject), new Claim("email", TestTokens.Email)],
                "test"
            )
        );

        var result = Callers.Get(caller);

        Assert.Equal(new Caller(TestTokens.Subject, TestTokens.Email), result.Value);
    }

    [Fact]
    public void Get_ForAnAccessTokenWithoutAnEmail_SaysNone()
    {
        var caller = new ClaimsPrincipal(
            new ClaimsIdentity([new Claim("sub", TestTokens.Subject)], "test")
        );

        var result = Callers.Get(caller);

        Assert.Equal(new Caller(TestTokens.Subject, null), result.Value);
    }

    [Fact]
    public async Task GetMe_RespondsWithTheCallersSubjectAndEmail()
    {
        using var client = factory.CreateSignedInClient(
            subject: "0198f1a2-0000-7000-8000-000000000001",
            email: "caller@example.test"
        );

        using var response = await client.GetAsync("/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        var me = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("0198f1a2-0000-7000-8000-000000000001", me.GetProperty("subject").GetString());
        Assert.Equal("caller@example.test", me.GetProperty("email").GetString());
    }
}

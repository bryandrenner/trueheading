using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Api.Tests;

/// <summary>
/// What joining refuses before it reaches the database, and the settings it needs. What
/// it stores is tested against a real database, in <c>apps/api-database-tests</c>.
/// </summary>
public sealed class JoinEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Join_WithoutTheAgeAttestation_GetsAValidationProblem_ForThatField()
    {
        using var client = factory.CreateSignedInClient();

        using var response = await client.PostAsJsonAsync(
            "/internal/join",
            new
            {
                displayName = "Ada",
                attestsMinimumAge = false,
                termsVersion = factory.Join.TermsVersion,
                privacyPolicyVersion = factory.Join.PrivacyPolicyVersion,
            },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal("badRequest", problem.RootElement.GetProperty("code").GetString());
        Assert.Equal(
            ["attestsMinimumAge"],
            problem.RootElement.GetProperty("errors").EnumerateObject().Select(field => field.Name)
        );
        Assert.Equal(
            ["required"],
            problem
                .RootElement.GetProperty("errorCodes")
                .GetProperty("attestsMinimumAge")
                .EnumerateArray()
                .Select(code => code.GetString())
        );
    }

    [Fact]
    public async Task Join_AcceptingAnOldVersion_GetsALegalDocumentsChangedProblem()
    {
        using var client = factory.CreateSignedInClient();

        using var response = await client.PostAsJsonAsync(
            "/internal/join",
            new
            {
                displayName = "Ada",
                attestsMinimumAge = true,
                termsVersion = "2020-01-01",
                privacyPolicyVersion = factory.Join.PrivacyPolicyVersion,
            },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal("legalDocumentsChanged", problem.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task AcceptLegalDocuments_AcceptingNothing_GetsAValidationProblem()
    {
        using var client = factory.CreateSignedInClient();

        using var response = await client.PostAsJsonAsync(
            "/internal/legal-acceptances",
            new { },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("Join:TermsUrl", "", "Join__TermsUrl")]
    [InlineData("Join:TermsUrl", "/terms", "Join__TermsUrl")]
    [InlineData("Join:PrivacyPolicyUrl", "", "Join__PrivacyPolicyUrl")]
    [InlineData("Join:HomepageUrl", "", "Join__HomepageUrl")]
    [InlineData("Join:HomepageUrl", "/", "Join__HomepageUrl")]
    [InlineData("Join:TermsVersion", "", "Join__TermsVersion")]
    [InlineData("Join:PrivacyPolicyVersion", "", "Join__PrivacyPolicyVersion")]
    [InlineData("Join:MinimumAge", "0", "Join__MinimumAge")]
    public void InvalidSetting_FailsStartup_NamingIt(string key, string value, string variable)
    {
        using var unconfiguredFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting(key, value)
        );

        var error = Assert.Throws<OptionsValidationException>(() =>
            unconfiguredFactory.CreateClient()
        );

        Assert.Contains(variable, error.Message, StringComparison.Ordinal);
    }

    private static async Task<JsonDocument> ReadProblemAsync(HttpResponseMessage response)
    {
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        return await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
    }
}

using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// The OIDC clients' settings, which stop the host at startup, naming what's wrong,
/// before it registers any client. Registering them needs the database, so it's covered
/// in <c>apps/identity-database-tests</c>.
/// </summary>
public sealed class OidcClientsOptionsTests(IdentityFactory factory)
    : IClassFixture<IdentityFactory>
{
    [Fact]
    public void ClientWithoutASecret_FailsStartup_NamingTheSetting()
    {
        var error = StartupError(
            ("OidcClients:web-client:RedirectUris:0", "https://app.example.test/signin-oidc")
        );

        Assert.Contains("OidcClients__web-client__ClientSecret", error, StringComparison.Ordinal);
    }

    [Fact]
    public void ClientWithoutARedirectUri_FailsStartup_NamingTheSetting()
    {
        var error = StartupError(("OidcClients:web-client:ClientSecret", "a-secret"));

        Assert.Contains(
            "OidcClients__web-client__RedirectUris__0",
            error,
            StringComparison.Ordinal
        );
    }

    [Theory]
    [InlineData("RedirectUris")]
    [InlineData("PostSignOutRedirectUris")]
    public void RelativeRedirectUri_FailsStartup_NamingIt(string setting)
    {
        var error = StartupError(
            ("OidcClients:web-client:ClientSecret", "a-secret"),
            ("OidcClients:web-client:RedirectUris:0", "https://app.example.test/signin-oidc"),
            ($"OidcClients:web-client:{setting}:1", "/relative")
        );

        Assert.Contains(
            "OidcClients__web-client has a redirect URI that isn't an absolute HTTP or HTTPS URI: /relative",
            error,
            StringComparison.Ordinal
        );
    }

    private string StartupError(params (string Key, string Value)[] settings)
    {
        using var configured = factory.WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }
        });

        return Assert.Throws<OptionsValidationException>(() => configured.CreateClient()).Message;
    }
}

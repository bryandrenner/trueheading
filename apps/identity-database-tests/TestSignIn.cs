using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Stands in for the identity host's sign-in cookie, whose UI doesn't exist yet: a
/// request is signed in as the identity whose ID it names in <see cref="Header"/>, and
/// otherwise isn't signed in.
/// </summary>
internal sealed class TestSignIn(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder
) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string Header = "X-Test-Identity";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(Header, out var identityId))
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        // The claim that Identity's `UserManager.GetUserAsync` reads the ID from.
        var principal = new ClaimsPrincipal(
            new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, identityId!)], Scheme.Name)
        );
        return Task.FromResult(
            AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name))
        );
    }
}

using B2cStarter.IdentityStore;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity;

/// <summary>
/// The identity host's database, and what keeps its data there: ASP.NET Core
/// Identity's identities, its sign-in cookie, and the data protection keys that
/// protect that cookie.
/// </summary>
internal static class IdentityStoreExtensions
{
    /// <summary>
    /// Where a signed-out visitor is sent to sign in, with the request to return to in
    /// <c>ReturnUrl</c>. The sign-in UI serves it, and signs in through
    /// <c>EmailSignInEndpoints</c>.
    /// </summary>
    public const string SignInPath = "/sign-in";

    public static WebApplicationBuilder AddIdentityStore(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<IdentityDatabaseOptions>(builder.Configuration);
        builder.Services.AddDbContext<IdentityStoreDbContext>(
            (services, options) =>
                options.UseNpgsql(
                    services
                        .GetRequiredService<IOptions<IdentityDatabaseOptions>>()
                        .Value.ConnectionString
                )
        );

        // Untagged, so `/health` runs it, and `/alive` doesn't, so that an outage of
        // the database doesn't get a healthy process restarted.
        builder.Services.AddHealthChecks().AddDbContextCheck<IdentityStoreDbContext>("database");

        // Shared by every instance, so that a cookie that one issues, another accepts.
        builder.Services.AddDataProtection().PersistKeysToDbContext<IdentityStoreDbContext>();

        // `AddIdentityCore`, rather than `AddIdentity`, which would add roles and
        // Identity's own UI. An email is one identity, however it's cased. Each identity's
        // username is its email, which may hold any character an email can, rather than
        // only those Identity allows by default, which are ASCII.
        builder
            .Services.AddIdentityCore<IdentityUser<Guid>>(options =>
            {
                options.User.RequireUniqueEmail = true;
                options.User.AllowedUserNameCharacters = "";
            })
            .AddEntityFrameworkStores<IdentityStoreDbContext>()
            .AddSignInManager();

        builder
            .Services.AddAuthentication(IdentityConstants.ApplicationScheme)
            .AddIdentityCookies(cookies =>
                cookies.ApplicationCookie?.Configure(options => options.LoginPath = SignInPath)
            );

        return builder;
    }
}

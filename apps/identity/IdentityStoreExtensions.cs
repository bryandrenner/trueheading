using B2cStarter.IdentityStore;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;

namespace B2cStarter.Identity;

/// <summary>
/// The identity host's database, and what keeps its data there: ASP.NET Core
/// Identity's identities, its sign-in cookie, and the data protection keys that
/// protect that cookie.
/// </summary>
internal static class IdentityStoreExtensions
{
    public static WebApplicationBuilder AddIdentityStore(this WebApplicationBuilder builder)
    {
        builder.AddIdentityStoreDatabase();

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
                cookies.ApplicationCookie?.Configure(options =>
                    options.LoginPath = IdentityUiPaths.SignIn
                )
            );

        return builder;
    }
}

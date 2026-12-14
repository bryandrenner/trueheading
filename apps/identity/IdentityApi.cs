using B2cStarter.Identity.ChangeEmail;
using B2cStarter.Identity.SignIn;

namespace B2cStarter.Identity;

/// <summary>What the sign-in UI calls, all of it beneath one path.</summary>
internal static class IdentityApi
{
    public const string Path = "/api";

    public static WebApplication MapIdentityApi(this WebApplication app)
    {
        var api = app.MapGroup(Path);
        api.MapEmailSignIn();
        api.MapEmailChange();

        // So that a path that nothing above serves, or a request that one of them refuses
        // to match, such as for a body that isn't JSON, gets a 404, rather than the sign-in
        // UI, which every other path goes to.
        api.Map("/{**path}", () => TypedResults.NotFound());

        return app;
    }
}

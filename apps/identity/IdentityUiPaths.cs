namespace B2cStarter.Identity;

/// <summary>
/// The paths of the sign-in UI's pages that the identity host sends a browser to, or links
/// to from an email. Each is a route of the SPA, in <c>apps/identity-spa/src/routes/</c>.
/// </summary>
internal static class IdentityUiPaths
{
    /// <summary>
    /// Where a signed-out visitor is sent to sign in, with the request to return to in
    /// <c>ReturnUrl</c>. It signs in through <c>EmailSignInEndpoints</c>.
    /// </summary>
    public const string SignIn = "/sign-in";

    /// <summary>The page of the sign-in email's link.</summary>
    public const string SignInLink = "/sign-in/link";

    /// <summary>The page for a browser that's signed in with no client to return to.</summary>
    public const string SignedIn = "/signed-in";

    /// <summary>
    /// The page where a signed-in identity asks to change its email, through
    /// <c>EmailChangeEndpoints</c>.
    /// </summary>
    public const string ChangeEmail = "/change-email";

    /// <summary>The page of the email change's link.</summary>
    public const string ChangeEmailLink = "/change-email/link";
}

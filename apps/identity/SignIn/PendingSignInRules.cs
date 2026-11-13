using B2cStarter.IdentityStore;

namespace B2cStarter.Identity.SignIn;

/// <summary>The rules of a pending sign-in, which depend on nothing but it and the time.</summary>
internal static class PendingSignInRules
{
    public const int MaxWrongCodes = 5;

    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    public static bool IsRedeemable(PendingSignIn pendingSignIn, DateTimeOffset now) =>
        pendingSignIn.UsedAt is null
        && pendingSignIn.SupersededAt is null
        && now < pendingSignIn.ExpiresAt;

    public static bool HasCodeAttemptsLeft(PendingSignIn pendingSignIn) =>
        pendingSignIn.WrongCodes < MaxWrongCodes;
}

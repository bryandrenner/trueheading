using B2cStarter.Identity.SignIn;
using B2cStarter.IdentityStore;

namespace B2cStarter.Identity.ChangeEmail;

/// <summary>
/// The rules of a pending email change, which depend on nothing but it and the time.
/// Its lifetime and its limit of wrong codes are a sign-in's.
/// </summary>
internal static class PendingEmailChangeRules
{
    public static bool IsRedeemable(PendingEmailChange pendingChange, DateTimeOffset now) =>
        pendingChange.UsedAt is null
        && pendingChange.SupersededAt is null
        && now < pendingChange.ExpiresAt;

    public static bool HasCodeAttemptsLeft(PendingEmailChange pendingChange) =>
        pendingChange.WrongCodes < PendingSignInRules.MaxWrongCodes;
}

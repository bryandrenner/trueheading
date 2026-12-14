using B2cStarter.IdentityStore;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>
/// The rules of every pending email proof, such as a sign-in or an email change, which
/// depend on nothing but it and the time.
/// </summary>
internal static class EmailProofRules
{
    public const int MaxWrongCodes = 5;

    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    public static bool IsRedeemable(IPendingEmailProof pendingProof, DateTimeOffset now) =>
        pendingProof.UsedAt is null
        && pendingProof.SupersededAt is null
        && now < pendingProof.ExpiresAt;

    public static bool HasCodeAttemptsLeft(IPendingEmailProof pendingProof) =>
        pendingProof.WrongCodes < MaxWrongCodes;
}

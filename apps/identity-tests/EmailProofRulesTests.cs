using B2cStarter.Identity.EmailProofs;
using B2cStarter.IdentityStore;

namespace B2cStarter.Identity.Tests;

/// <summary>When a pending email proof's link and code still work, such as a sign-in's.</summary>
public sealed class EmailProofRulesTests
{
    private static readonly DateTimeOffset RequestedAt = new(2026, 11, 5, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void IsRedeemable_WithinItsLifetime()
    {
        var pendingSignIn = New();

        Assert.True(
            EmailProofRules.IsRedeemable(pendingSignIn, RequestedAt.AddMinutes(14).AddSeconds(59))
        );
    }

    [Fact]
    public void IsNotRedeemable_After15Minutes()
    {
        var pendingSignIn = New();

        Assert.False(EmailProofRules.IsRedeemable(pendingSignIn, RequestedAt.AddMinutes(15)));
    }

    [Fact]
    public void IsNotRedeemable_OnceUsed()
    {
        var pendingSignIn = New();
        pendingSignIn.UsedAt = RequestedAt.AddMinutes(1);

        Assert.False(EmailProofRules.IsRedeemable(pendingSignIn, RequestedAt.AddMinutes(2)));
    }

    [Fact]
    public void IsNotRedeemable_OnceSuperseded()
    {
        var pendingSignIn = New();
        pendingSignIn.SupersededAt = RequestedAt.AddMinutes(1);

        Assert.False(EmailProofRules.IsRedeemable(pendingSignIn, RequestedAt.AddMinutes(2)));
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(4, true)]
    [InlineData(5, false)]
    public void HasCodeAttemptsLeft_UntilFiveWrongCodes(int wrongCodes, bool expected)
    {
        var pendingSignIn = New();
        pendingSignIn.WrongCodes = wrongCodes;

        Assert.Equal(expected, EmailProofRules.HasCodeAttemptsLeft(pendingSignIn));
    }

    private static PendingSignIn New() =>
        new()
        {
            Email = "ada@example.test",
            NormalizedEmail = "ADA@EXAMPLE.TEST",
            LinkTokenHash = [1],
            CodeHash = [2],
            BrowserBindingHash = [3],
            RequestedAt = RequestedAt,
            ExpiresAt = RequestedAt + EmailProofRules.Lifetime,
        };
}

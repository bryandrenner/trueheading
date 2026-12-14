using B2cStarter.Identity.EmailProofs;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// How an email that a visitor types is read, so that one address, typed two ways, is
/// one identity.
/// </summary>
public sealed class EmailAddressTests
{
    [Fact]
    public void TryParse_TrimsTheAddress()
    {
        Assert.True(EmailAddress.TryParse("  ada@example.test \t", out var email));

        Assert.Equal("ada@example.test", email.Value);
    }

    // `é` typed as `e` and a combining accent is the same address as `é` precomposed.
    [Fact]
    public void TryParse_NormalizesToNfc()
    {
        Assert.True(EmailAddress.TryParse("re\u0301mi@example.test", out var decomposed));
        Assert.True(EmailAddress.TryParse("r\u00e9mi@example.test", out var precomposed));

        Assert.Equal(precomposed, decomposed);
        Assert.Equal("r\u00e9mi@example.test", decomposed.Value);
    }

    // Identity's lookup normalizer compares it ignoring case, so this keeps it as typed,
    // for the email to be sent to.
    [Fact]
    public void TryParse_KeepsTheCase()
    {
        Assert.True(EmailAddress.TryParse("Ada@Example.test", out var email));

        Assert.Equal("Ada@Example.test", email.Value);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("ada")]
    [InlineData("ada@")]
    [InlineData("@example.test")]
    [InlineData("Ada <ada@example.test>")]
    [InlineData("ada@example.test, grace@example.test")]
    [InlineData("ada.@example.test")]
    [InlineData("ada@example.test.")]
    public void TryParse_RefusesWhatIsntOneAddressAlone(string? input)
    {
        Assert.False(EmailAddress.TryParse(input, out _));
    }

    [Fact]
    public void TryParse_RefusesAnAddressLongerThanSmtpAllows()
    {
        var tooLong =
            new string('a', EmailAddress.MaxLength - "@example.test".Length + 1) + "@example.test";

        Assert.False(EmailAddress.TryParse(tooLong, out _));
    }

    // The test host isn't in invariant globalization mode, as the identity host's project
    // mustn't be. The identity host's image tests show that the image starts at all.
    [Fact]
    public void EnsureNormalizationWorks_WithIcu_DoesNotThrow()
    {
        EmailAddress.EnsureNormalizationWorks();
    }
}

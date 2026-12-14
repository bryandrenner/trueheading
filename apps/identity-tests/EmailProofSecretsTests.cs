using B2cStarter.Identity.EmailProofs;

namespace B2cStarter.Identity.Tests;

/// <summary>The secrets that a sign-in email carries, and how they're kept.</summary>
public sealed class EmailProofSecretsTests
{
    [Fact]
    public void New_MakesASixDigitCode()
    {
        var secrets = EmailProofSecrets.New();

        Assert.Matches("^[0-9]{6}$", secrets.Code);
    }

    [Fact]
    public void New_MakesDifferentSecretsEachTime()
    {
        var first = EmailProofSecrets.New();
        var second = EmailProofSecrets.New();

        Assert.NotEqual(first.LinkToken, second.LinkToken);
        Assert.NotEqual(first.BrowserBinding, second.BrowserBinding);
    }

    // As a URL's fragment and a cookie's value carry them, without escaping.
    [Fact]
    public void New_MakesUrlSafeTokens()
    {
        var secrets = EmailProofSecrets.New();

        Assert.Matches("^[A-Za-z0-9_-]{43}$", secrets.LinkToken);
        Assert.Matches("^[A-Za-z0-9_-]{43}$", secrets.BrowserBinding);
    }

    [Theory]
    [InlineData("123456", "123456")]
    [InlineData(" 123 456 ", "123456")]
    [InlineData("012345", "012345")]
    public void TryParseCode_ReadsTheDigits_IgnoringSpaces(string input, string expected)
    {
        Assert.True(EmailProofSecrets.TryParseCode(input, out var code));

        Assert.Equal(expected, code);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("12345")]
    [InlineData("1234567")]
    [InlineData("12345a")]
    [InlineData("１２３４５６")]
    public void TryParseCode_RefusesAnythingButSixDigits(string? input)
    {
        Assert.False(EmailProofSecrets.TryParseCode(input, out _));
    }

    // So that the code can be checked only with the asking browser's cookie.
    [Fact]
    public void HashCode_DependsOnTheBrowserBinding()
    {
        var first = EmailProofSecrets.HashCode("123456", "first-browser");
        var second = EmailProofSecrets.HashCode("123456", "second-browser");

        Assert.False(EmailProofSecrets.Matches(first, second));
        Assert.True(
            EmailProofSecrets.Matches(first, EmailProofSecrets.HashCode("123456", "first-browser"))
        );
    }
}

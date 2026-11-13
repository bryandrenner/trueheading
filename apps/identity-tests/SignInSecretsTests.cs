using B2cStarter.Identity.SignIn;

namespace B2cStarter.Identity.Tests;

/// <summary>The secrets that a sign-in email carries, and how they're kept.</summary>
public sealed class SignInSecretsTests
{
    [Fact]
    public void New_MakesASixDigitCode()
    {
        var secrets = SignInSecrets.New();

        Assert.Matches("^[0-9]{6}$", secrets.Code);
    }

    [Fact]
    public void New_MakesDifferentSecretsEachTime()
    {
        var first = SignInSecrets.New();
        var second = SignInSecrets.New();

        Assert.NotEqual(first.LinkToken, second.LinkToken);
        Assert.NotEqual(first.BrowserBinding, second.BrowserBinding);
    }

    // As a URL's fragment and a cookie's value carry them, without escaping.
    [Fact]
    public void New_MakesUrlSafeTokens()
    {
        var secrets = SignInSecrets.New();

        Assert.Matches("^[A-Za-z0-9_-]{43}$", secrets.LinkToken);
        Assert.Matches("^[A-Za-z0-9_-]{43}$", secrets.BrowserBinding);
    }

    [Theory]
    [InlineData("123456", "123456")]
    [InlineData(" 123 456 ", "123456")]
    [InlineData("012345", "012345")]
    public void TryParseCode_ReadsTheDigits_IgnoringSpaces(string input, string expected)
    {
        Assert.True(SignInSecrets.TryParseCode(input, out var code));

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
        Assert.False(SignInSecrets.TryParseCode(input, out _));
    }

    // So that the code can be checked only with the asking browser's cookie.
    [Fact]
    public void HashCode_DependsOnTheBrowserBinding()
    {
        var first = SignInSecrets.HashCode("123456", "first-browser");
        var second = SignInSecrets.HashCode("123456", "second-browser");

        Assert.False(SignInSecrets.Matches(first, second));
        Assert.True(
            SignInSecrets.Matches(first, SignInSecrets.HashCode("123456", "first-browser"))
        );
    }
}

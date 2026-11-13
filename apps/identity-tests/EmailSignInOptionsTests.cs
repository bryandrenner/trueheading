using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// The settings that signing in with an email needs, which stop the host at startup,
/// naming what's wrong.
/// </summary>
public sealed class EmailSignInOptionsTests(IdentityFactory factory)
    : IClassFixture<IdentityFactory>
{
    [Theory]
    [InlineData("SignIn:PublicUrl", "SignIn__PublicUrl")]
    [InlineData("Email:SmtpHost", "Email__SmtpHost")]
    [InlineData("Email:SenderAddress", "Email__SenderAddress")]
    public void MissingSetting_FailsStartup_NamingIt(string key, string named)
    {
        var error = StartupError((key, null));

        Assert.Contains(named, error, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("/relative")]
    [InlineData("ftp://auth.example.test")]
    public void PublicUrl_ThatIsntAbsoluteHttp_FailsStartup_NamingIt(string url)
    {
        var error = StartupError(("SignIn:PublicUrl", url));

        Assert.Contains("SignIn__PublicUrl", error, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("SignIn:EmailsPerAddressPerDay", "SignIn__EmailsPerAddressPerDay")]
    [InlineData("SignIn:RequestsPerIpPerHour", "SignIn__RequestsPerIpPerHour")]
    public void Limit_OfZero_FailsStartup_NamingIt(string key, string named)
    {
        var error = StartupError((key, "0"));

        Assert.Contains(named, error, StringComparison.Ordinal);
    }

    private string StartupError(params (string Key, string? Value)[] settings)
    {
        using var configured = factory.WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }
        });

        return Assert.Throws<OptionsValidationException>(() => configured.CreateClient()).Message;
    }
}

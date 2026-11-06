using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Email.Tests;

/// <summary>
/// A host that sends email stops at startup, naming the setting, when one is missing or
/// invalid, rather than when it first sends.
/// </summary>
public sealed class EmailOptionsTests
{
    private static readonly Dictionary<string, string?> EverySetting = new()
    {
        ["Email:SmtpHost"] = "localhost",
        ["Email:SmtpPort"] = "1025",
        ["Email:SenderAddress"] = "hello@example.test",
        ["Email:SenderName"] = "B2C Starter",
    };

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Start_WithEverySetting_Starts()
    {
        using var host = HostWith(EverySetting);

        await host.StartAsync(CancellationToken);
        await host.StopAsync(CancellationToken);
    }

    [Theory]
    [InlineData("Email:SmtpHost", null, "Email__SmtpHost")]
    [InlineData("Email:SmtpPort", null, "Email__SmtpPort")]
    [InlineData("Email:SenderAddress", null, "Email__SenderAddress")]
    [InlineData("Email:SenderAddress", "not an address", "Email__SenderAddress")]
    [InlineData("Email:SenderName", null, "Email__SenderName")]
    [InlineData("Email:SmtpSecurity", "Sometimes", "SmtpSecurity")]
    [InlineData("Email:Timeout", "00:10:00", "Email__Timeout")]
    public async Task Start_WithABadSetting_FailsNamingIt(string key, string? value, string named)
    {
        using var host = HostWith(new(EverySetting) { [key] = value });

        var exception = await Assert.ThrowsAnyAsync<Exception>(() =>
            host.StartAsync(CancellationToken)
        );

        Assert.True(
            exception is OptionsValidationException or InvalidOperationException,
            exception.ToString()
        );
        Assert.Contains(named, exception.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Defaults_RequireStartTls_AndTimeOutAfterTenSeconds()
    {
        var options = new EmailOptions();

        Assert.Equal(SmtpSecurity.StartTls, options.SmtpSecurity);
        Assert.Equal(TimeSpan.FromSeconds(10), options.Timeout);
    }

    private static IHost HostWith(Dictionary<string, string?> settings)
    {
        var builder = Host.CreateEmptyApplicationBuilder(new HostApplicationBuilderSettings());
        builder.Configuration.AddInMemoryCollection(settings);
        builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName));

        return builder.Build();
    }
}

namespace B2cStarter.Email.Tests;

/// <summary>Which addresses the sender can send to.</summary>
public sealed class EmailRecipientsTests
{
    [Theory]
    [InlineData("ada@example.test")]
    [InlineData("ada+tag@example.test")]
    [InlineData("rémi@example.test")]
    [InlineData("\"ada lovelace\"@example.test")]
    public void CanSendTo_OneAddress(string address)
    {
        Assert.True(EmailRecipients.CanSendTo(address));
    }

    // Each of these, MimeKit refuses, or would send to something other than what's given.
    [Theory]
    [InlineData("")]
    [InlineData("ada")]
    [InlineData("ada.@example.test")]
    [InlineData("ada@example.test.")]
    [InlineData("Ada <ada@example.test>")]
    [InlineData("(comment)ada@example.test")]
    [InlineData("ada@example.test, grace@example.test")]
    public void CannotSendTo_AnythingElse(string address)
    {
        Assert.False(EmailRecipients.CanSendTo(address));
    }
}

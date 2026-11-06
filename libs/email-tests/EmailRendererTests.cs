using B2cStarter.Email.Tests.Templates;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace B2cStarter.Email.Tests;

public sealed class EmailRendererTests
{
    private static readonly ExampleEmail.Content Content = new(
        "Ada",
        new Uri("https://app.example.test/continue?token=abc")
    );

    [Fact]
    public async Task Render_DeclaresItsLanguage_OnTheDocumentAndTheBody()
    {
        var email = await RenderAsync(Content);

        Assert.StartsWith("<!DOCTYPE html>", email.Html.TrimStart(), StringComparison.Ordinal);
        Assert.Contains("<html lang=\"en\" dir=\"ltr\">", email.Html, StringComparison.Ordinal);
        Assert.Contains(
            "<div role=\"article\" aria-roledescription=\"email\" aria-label=\"Your example email\" lang=\"en\" dir=\"ltr\">",
            email.Html,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task Render_TakesItsCopyFromItsResources()
    {
        var email = await RenderAsync(Content);

        Assert.Equal("Your example email", email.Subject);
        Assert.Contains("<title>Your example email</title>", email.Html, StringComparison.Ordinal);
        Assert.Contains("<h1>Hello, Ada</h1>", email.Html, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Render_LinksWithTheModel()
    {
        var email = await RenderAsync(Content);

        Assert.Contains(
            "<a href=\"https://app.example.test/continue?token=abc\">Carry on</a>",
            email.Html,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task Render_GivesAPlainTextPart_WithTheLinkWrittenOut()
    {
        var email = await RenderAsync(Content);

        Assert.Equal(
            """
            Hello, Ada

            Follow the link to carry on.

            Carry on: https://app.example.test/continue?token=abc
            """,
            email.PlainText
        );
    }

    [Fact]
    public async Task Render_EncodesTheModel_InTheHtmlPart()
    {
        var email = await RenderAsync(Content with { Name = "<script>alert(1)</script>" });

        Assert.DoesNotContain("<script>", email.Html, StringComparison.Ordinal);
        Assert.Contains("&lt;script&gt;", email.Html, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Render_TemplateWithoutItsLayout_Fails()
    {
        var exception = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Renderer().RenderAsync<LayoutlessEmail, string>("Hello")
        );

        Assert.Contains(nameof(LayoutlessEmail), exception.Message, StringComparison.Ordinal);
    }

    private static Task<RenderedEmail> RenderAsync(ExampleEmail.Content content) =>
        Renderer().RenderAsync<ExampleEmail, ExampleEmail.Content>(content);

    private static EmailRenderer Renderer()
    {
        var services = new ServiceCollection()
            .AddLogging()
            .AddLocalization()
            .BuildServiceProvider();

        return new EmailRenderer(services, NullLoggerFactory.Instance);
    }
}

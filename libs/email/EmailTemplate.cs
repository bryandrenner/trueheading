using Microsoft.AspNetCore.Components;

namespace B2cStarter.Email;

/// <summary>
/// One kind of email, such as the sign-in email: a Razor component that renders its HTML
/// part inside an <see cref="EmailLayout"/>, and gives its subject and plain-text part.
/// Derive from <see cref="EmailTemplate{TModel}"/>, rather than from this.
/// </summary>
public abstract class EmailTemplate : ComponentBase
{
    /// <summary>The subject line, which is also the HTML part's title.</summary>
    public abstract string Subject { get; }

    /// <summary>
    /// The plain-text part, for a client that doesn't show HTML, or a person who prefers
    /// it. It says what the HTML part says, with each link written out.
    /// </summary>
    public abstract string PlainText { get; }
}

/// <summary>
/// One kind of email, rendered from a <typeparamref name="TModel"/>, which holds what
/// varies from one email to the next, such as a sign-in link. Its copy comes from a
/// <c>.resx</c> file beside it, through an injected <c>IStringLocalizer</c>.
/// </summary>
/// <example>
/// <code>
/// @* SignInEmail.razor, beside SignInEmail.resx *@
/// @inherits EmailTemplate&lt;SignInEmail.Content&gt;
/// @inject IStringLocalizer&lt;SignInEmail&gt; Copy
///
/// &lt;EmailLayout Template="this"&gt;
///     &lt;p&gt;&lt;a href="@Model.Link"&gt;@Copy["SignIn"]&lt;/a&gt;&lt;/p&gt;
/// &lt;/EmailLayout&gt;
///
/// @code {
///     public sealed record Content(Uri Link);
///
///     public override string Subject =&gt; Copy["Subject"];
///     public override string PlainText =&gt; $"{Copy["SignIn"]}: {Model.Link}";
/// }
/// </code>
/// </example>
public abstract class EmailTemplate<TModel> : EmailTemplate
    where TModel : notnull
{
    [Parameter, EditorRequired]
    public TModel Model { get; set; } = default!;
}

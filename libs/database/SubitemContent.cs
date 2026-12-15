using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using B2cStarter.ServiceDefaults;

namespace B2cStarter.Database;

/// <summary>
/// What a user gives for a subitem, as they gave it, before it's checked. Each value is as
/// loosely typed as a client may send it, so that each mistake is an error by its field,
/// rather than a request that can't be read.
/// </summary>
/// <param name="CanonicalId">What its business item's users call it.</param>
/// <param name="Name">What it's called, on one line.</param>
/// <param name="Month">A year and a month, such as <c>2027-03</c>.</param>
/// <param name="Draft">Whether it's a draft, which may leave out every field.</param>
public sealed record SubitemFields(string? CanonicalId, string? Name, string? Month, bool Draft)
{
    // The names that a client knows each field by, which its errors are keyed by.
    public const string CanonicalIdField = "canonicalId";
    public const string NameField = "name";
    public const string MonthField = "month";
    public const string DraftField = "draft";
}

/// <summary>
/// The code of each error that a subitem's field can have, besides those that any field
/// can, in <see cref="FieldErrorCodes"/>. A draft's empty field isn't an error.
/// </summary>
public static class SubitemErrorCodes
{
    /// <summary>
    /// Another finished subitem of its business item, outside the trash, has it, such as its
    /// canonical ID or month, which a finished subitem can't share.
    /// </summary>
    public const string Taken = "taken";

    /// <summary>
    /// It would change a finished subitem's canonical ID, which can't be changed.
    /// </summary>
    public const string Unchangeable = "unchangeable";
}

/// <summary>
/// A subitem's content, once checked, so that nothing unchecked can be stored. Text is
/// trimmed and normalized to NFC, and a month is the first day of it. A draft may leave out
/// every field, its canonical ID too. Otherwise, every field is required. What a draft
/// holds is checked as a finished subitem's is.
/// </summary>
/// <remarks>
/// Its canonical ID follows <see cref="BusinessItemContent"/>'s rules, which the vision says
/// that the two share, though they're copied, rather than shared, until a third entity
/// shows what to abstract.
/// </remarks>
public sealed partial record SubitemContent
{
    public const int CanonicalIdMaxLength = 64;
    public const int NameMaxLength = 200;

    /// <summary>How a month is written, as ISO 8601 writes a year and a month.</summary>
    public const string MonthFormat = "yyyy-MM";

    private SubitemContent() { }

    public required bool IsDraft { get; init; }

    // Each is present unless it's a draft, as `TryParse` makes sure.
    public required string? CanonicalId { get; init; }
    public required string? Name { get; init; }

    /// <summary>The first day of its month.</summary>
    public required DateOnly? Month { get; init; }

    /// <summary>The content, or every field's error, in the order of the fields.</summary>
    public static bool TryParse(
        SubitemFields fields,
        [NotNullWhen(true)] out SubitemContent? content,
        out IReadOnlyList<FieldError> errors
    )
    {
        ArgumentNullException.ThrowIfNull(fields);

        var found = new List<FieldError>();
        // A draft's empty field is left out, rather than an error.
        var isRequired = !fields.Draft;
        var canonicalId = ParseCanonicalId(fields.CanonicalId, isRequired, found);
        var name = ParseName(fields.Name, isRequired, found);
        var month = ParseMonth(fields.Month, isRequired, found);

        errors = found;
        content =
            found.Count == 0
                ? new SubitemContent
                {
                    IsDraft = fields.Draft,
                    CanonicalId = canonicalId,
                    Name = name,
                    Month = month,
                }
                : null;
        return content is not null;
    }

    /// <summary>The content, for content that's known to be valid, such as seeds.</summary>
    /// <exception cref="ArgumentException">A field isn't valid, naming each.</exception>
    public static SubitemContent Parse(SubitemFields fields)
    {
        if (TryParse(fields, out var content, out var errors))
        {
            return content;
        }

        throw new ArgumentException(
            string.Join(" ", errors.Select(error => $"{error.Field}: {error.Message}")),
            nameof(fields)
        );
    }

    /// <summary>A month as its year and month, such as <c>2027-03</c>.</summary>
    public static string FormatMonth(DateOnly month) =>
        month.ToString(MonthFormat, CultureInfo.InvariantCulture);

    private static string? ParseCanonicalId(string? input, bool isRequired, List<FieldError> errors)
    {
        var value = input?.Trim();
        if (string.IsNullOrEmpty(value))
        {
            if (isRequired)
            {
                errors.Add(Required(SubitemFields.CanonicalIdField, "Enter a canonical ID."));
            }

            return null;
        }

        if (!CanonicalIdPattern().IsMatch(value))
        {
            errors.Add(
                Invalid(
                    SubitemFields.CanonicalIdField,
                    $"Enter 1 to {CanonicalIdMaxLength} letters, digits, dots, underscores, and hyphens, starting with a letter or digit."
                )
            );
            return null;
        }

        return value;
    }

    private static string? ParseName(string? input, bool isRequired, List<FieldError> errors)
    {
        var value = input?.Trim().Normalize(NormalizationForm.FormC);
        if (string.IsNullOrEmpty(value))
        {
            if (isRequired)
            {
                errors.Add(Required(SubitemFields.NameField, "Enter a name."));
            }

            return null;
        }

        if (value.Length > NameMaxLength || value.Any(char.IsControl))
        {
            errors.Add(
                Invalid(
                    SubitemFields.NameField,
                    $"Enter a name of at most {NameMaxLength} characters, on one line."
                )
            );
            return null;
        }

        return value;
    }

    private static DateOnly? ParseMonth(string? input, bool isRequired, List<FieldError> errors)
    {
        var value = input?.Trim();
        if (string.IsNullOrEmpty(value))
        {
            if (isRequired)
            {
                errors.Add(Required(SubitemFields.MonthField, "Enter a month."));
            }

            return null;
        }

        // Exactly four digits of the year, and two of the month, which the format alone
        // wouldn't insist on. The first day of the month, which a date needs.
        if (
            !MonthPattern().IsMatch(value)
            || !DateOnly.TryParseExact(
                value,
                MonthFormat,
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out var month
            )
        )
        {
            errors.Add(
                Invalid(
                    SubitemFields.MonthField,
                    "Enter a year and a month, such as 2027-03, from 0001-01 to 9999-12."
                )
            );
            return null;
        }

        return month;
    }

    private static FieldError Required(string field, string message) =>
        new(field, FieldErrorCodes.Required, message);

    private static FieldError Invalid(string field, string message) =>
        new(field, FieldErrorCodes.Invalid, message);

    // A letter or digit, then letters, digits, `.`, `_`, and `-`, as BusinessItemContent's.
    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$", RegexOptions.CultureInvariant)]
    private static partial Regex CanonicalIdPattern();

    [GeneratedRegex("^[0-9]{4}-[0-9]{2}$", RegexOptions.CultureInvariant)]
    private static partial Regex MonthPattern();
}

using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace B2cStarter.Database;

/// <summary>
/// What a user gives for a BusinessItem, as they gave it, before it's checked. Each value
/// is as loosely typed as a client may send it, so that each mistake is an error by its
/// field, rather than a request that can't be read.
/// </summary>
/// <param name="CanonicalId">What the team's users call it.</param>
/// <param name="Name">What it's called, on one line.</param>
/// <param name="Start">When it starts.</param>
/// <param name="End">When it ends, which isn't before it starts.</param>
/// <param name="Measure">A decimal, as text, so that no digit is lost.</param>
/// <param name="Rank">A whole number, unique within the team.</param>
/// <param name="Tier"><c>A</c>, <c>B</c>, or <c>C</c>.</param>
/// <param name="Notes">Anything else, which may be left out.</param>
/// <param name="Draft">
/// Whether it's a draft, which may leave out every field but its canonical ID.
/// </param>
public sealed record BusinessItemFields(
    string? CanonicalId,
    string? Name,
    DateTimeOffset? Start,
    DateTimeOffset? End,
    string? Measure,
    double? Rank,
    string? Tier,
    string? Notes,
    bool Draft
)
{
    // The names that a client knows each field by, which its errors are keyed by.
    public const string CanonicalIdField = "canonicalId";
    public const string NameField = "name";
    public const string StartField = "start";
    public const string EndField = "end";
    public const string MeasureField = "measure";
    public const string RankField = "rank";
    public const string TierField = "tier";
    public const string NotesField = "notes";
    public const string DraftField = "draft";
}

/// <summary>What's wrong with one field, as a stable code, and in English.</summary>
/// <param name="Field">The field's name, such as <c>canonicalId</c>.</param>
/// <param name="Code">
/// What's wrong, which a client words in its user's language, such as
/// <see cref="BusinessItemErrorCodes.Taken"/>.
/// </param>
/// <param name="Message">What's wrong, in English.</param>
public sealed record FieldError(string Field, string Code, string Message);

/// <summary>The code of each error that a BusinessItem's field can have.</summary>
public static class BusinessItemErrorCodes
{
    /// <summary>It's required, and was left out, for an item that isn't a draft.</summary>
    public const string Required = "required";

    /// <summary>It isn't what the field takes, such as a rank that isn't a whole number.</summary>
    public const string Invalid = "invalid";

    /// <summary>It names one of the web client's pages, such as <c>new</c>.</summary>
    public const string Reserved = "reserved";

    /// <summary>Another item in the team has it, such as its canonical ID or rank.</summary>
    public const string Taken = "taken";

    /// <summary>
    /// An item in the team's trash has it, such as its canonical ID or rank, which it keeps,
    /// so that restoring it can't conflict.
    /// </summary>
    public const string TakenInTrash = "takenInTrash";

    /// <summary>The end is before the start.</summary>
    public const string BeforeStart = "beforeStart";
}

/// <summary>
/// A BusinessItem's content, once checked, so that nothing unchecked can be stored. Text
/// is trimmed and normalized to NFC, and times are in UTC, to the microsecond, as
/// PostgreSQL keeps them. A draft may leave out every field but its canonical ID, which
/// names it, and can't be changed. Otherwise, only its notes may be left out. What a
/// draft holds is checked as anything else's is.
/// </summary>
public sealed partial record BusinessItemContent
{
    public const int CanonicalIdMaxLength = 64;
    public const int NameMaxLength = 200;
    public const int NotesMaxLength = 4000;

    /// <summary>The measure's digits in all, as its column's <c>numeric</c> keeps them.</summary>
    public const int MeasurePrecision = 18;

    /// <summary>The measure's digits after the point.</summary>
    public const int MeasureScale = 4;

    /// <summary>
    /// The canonical IDs that name the web client's pages beside an item's, at
    /// <c>/items/new</c> and <c>/items/trash</c>, so that no item can be one, whatever its
    /// case.
    /// </summary>
    public static readonly IReadOnlyList<string> ReservedCanonicalIds = ["new", "trash"];

    private BusinessItemContent() { }

    public required string CanonicalId { get; init; }
    public required bool IsDraft { get; init; }

    // Each is present unless it's a draft, as `TryParse` makes sure.
    public required string? Name { get; init; }
    public required DateTimeOffset? StartsAt { get; init; }
    public required DateTimeOffset? EndsAt { get; init; }
    public required decimal? Measure { get; init; }
    public required int? Rank { get; init; }
    public required BusinessItemTier? Tier { get; init; }
    public string? Notes { get; init; }

    /// <summary>The content, or every field's error, in the order of the fields.</summary>
    public static bool TryParse(
        BusinessItemFields fields,
        [NotNullWhen(true)] out BusinessItemContent? content,
        out IReadOnlyList<FieldError> errors
    )
    {
        ArgumentNullException.ThrowIfNull(fields);

        var found = new List<FieldError>();
        // A draft's empty field is left out, rather than an error, but a draft still needs
        // its canonical ID, which names it.
        var isRequired = !fields.Draft;
        var canonicalId = ParseCanonicalId(fields.CanonicalId, found);
        var name = ParseName(fields.Name, isRequired, found);
        var startsAt = ParseTime(fields.Start, BusinessItemFields.StartField, isRequired, found);
        var endsAt = ParseTime(fields.End, BusinessItemFields.EndField, isRequired, found);
        if (startsAt is { } start && endsAt is { } end && end < start)
        {
            found.Add(
                new FieldError(
                    BusinessItemFields.EndField,
                    BusinessItemErrorCodes.BeforeStart,
                    "Enter an end that isn't before the start."
                )
            );
        }

        var measure = ParseMeasure(fields.Measure, isRequired, found);
        var rank = ParseRank(fields.Rank, isRequired, found);
        var tier = ParseTier(fields.Tier, isRequired, found);
        var notes = ParseNotes(fields.Notes, found);

        errors = found;
        content =
            found.Count == 0
                ? new BusinessItemContent
                {
                    CanonicalId = canonicalId!,
                    IsDraft = fields.Draft,
                    Name = name,
                    StartsAt = startsAt,
                    EndsAt = endsAt,
                    Measure = measure,
                    Rank = rank,
                    Tier = tier,
                    Notes = notes,
                }
                : null;
        return content is not null;
    }

    /// <summary>The content, for content that's known to be valid, such as seeds.</summary>
    /// <exception cref="ArgumentException">A field isn't valid, naming each.</exception>
    public static BusinessItemContent Parse(BusinessItemFields fields)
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

    /// <summary>
    /// A measure as text, with no more digits than it needs, such as <c>12.5</c> for a
    /// measure stored as <c>12.5000</c>.
    /// </summary>
    public static string FormatMeasure(decimal measure) =>
        // Dividing by one, at the most scale a decimal has, drops trailing zeros.
        (measure / 1.0000000000000000000000000000m).ToString(CultureInfo.InvariantCulture);

    private static string? ParseCanonicalId(string? input, List<FieldError> errors)
    {
        var value = input?.Trim();
        if (string.IsNullOrEmpty(value))
        {
            errors.Add(Required(BusinessItemFields.CanonicalIdField, "Enter a canonical ID."));
            return null;
        }

        if (!CanonicalIdPattern().IsMatch(value))
        {
            errors.Add(
                Invalid(
                    BusinessItemFields.CanonicalIdField,
                    $"Enter 1 to {CanonicalIdMaxLength} letters, digits, dots, underscores, and hyphens, starting with a letter or digit."
                )
            );
            return null;
        }

        if (ReservedCanonicalIds.Contains(value, StringComparer.OrdinalIgnoreCase))
        {
            errors.Add(
                new FieldError(
                    BusinessItemFields.CanonicalIdField,
                    BusinessItemErrorCodes.Reserved,
                    $"'{value}' names a page of the web client. Choose another canonical ID."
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
                errors.Add(Required(BusinessItemFields.NameField, "Enter a name."));
            }

            return null;
        }

        if (value.Length > NameMaxLength || value.Any(char.IsControl))
        {
            errors.Add(
                Invalid(
                    BusinessItemFields.NameField,
                    $"Enter a name of at most {NameMaxLength} characters, on one line."
                )
            );
            return null;
        }

        return value;
    }

    private static DateTimeOffset? ParseTime(
        DateTimeOffset? input,
        string field,
        bool isRequired,
        List<FieldError> errors
    )
    {
        if (input is not { } value)
        {
            if (isRequired)
            {
                errors.Add(
                    Required(
                        field,
                        field == BusinessItemFields.StartField
                            ? "Enter when it starts."
                            : "Enter when it ends."
                    )
                );
            }

            return null;
        }

        // To the microsecond, in UTC, as PostgreSQL keeps it, so that what's answered is
        // what's stored.
        var utc = value.ToUniversalTime();
        return utc.AddTicks(-(utc.Ticks % TimeSpan.TicksPerMicrosecond));
    }

    private static decimal? ParseMeasure(string? input, bool isRequired, List<FieldError> errors)
    {
        var value = input?.Trim();
        if (string.IsNullOrEmpty(value))
        {
            if (isRequired)
            {
                errors.Add(Required(BusinessItemFields.MeasureField, "Enter a measure."));
            }

            return null;
        }

        if (!MeasurePattern().IsMatch(value))
        {
            errors.Add(
                Invalid(
                    BusinessItemFields.MeasureField,
                    $"Enter a number, such as 12.5, with at most {MeasurePrecision - MeasureScale} digits before the point, and {MeasureScale} after it."
                )
            );
            return null;
        }

        return decimal.Parse(
            value,
            NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
            CultureInfo.InvariantCulture
        );
    }

    private static int? ParseRank(double? input, bool isRequired, List<FieldError> errors)
    {
        if (input is not { } value)
        {
            if (isRequired)
            {
                errors.Add(Required(BusinessItemFields.RankField, "Enter a rank."));
            }

            return null;
        }

        if (!double.IsInteger(value) || value < 1 || value > int.MaxValue)
        {
            errors.Add(
                Invalid(
                    BusinessItemFields.RankField,
                    $"Enter a whole number from 1 to {int.MaxValue}."
                )
            );
            return null;
        }

        return (int)value;
    }

    private static BusinessItemTier? ParseTier(
        string? input,
        bool isRequired,
        List<FieldError> errors
    )
    {
        switch (input)
        {
            case null or "":
                if (isRequired)
                {
                    errors.Add(Required(BusinessItemFields.TierField, "Choose a tier."));
                }

                return null;
            case "A":
                return BusinessItemTier.A;
            case "B":
                return BusinessItemTier.B;
            case "C":
                return BusinessItemTier.C;
            default:
                errors.Add(Invalid(BusinessItemFields.TierField, "Choose tier A, B, or C."));
                return null;
        }
    }

    private static string? ParseNotes(string? input, List<FieldError> errors)
    {
        var value = input?.Trim().Normalize(NormalizationForm.FormC);
        if (string.IsNullOrEmpty(value))
        {
            return null;
        }

        if (
            value.Length > NotesMaxLength
            || value.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t'))
        )
        {
            errors.Add(
                Invalid(
                    BusinessItemFields.NotesField,
                    $"Enter notes of at most {NotesMaxLength} characters."
                )
            );
            return null;
        }

        return value;
    }

    private static FieldError Required(string field, string message) =>
        new(field, BusinessItemErrorCodes.Required, message);

    private static FieldError Invalid(string field, string message) =>
        new(field, BusinessItemErrorCodes.Invalid, message);

    // A letter or digit, then letters, digits, `.`, `_`, and `-`, as the epic decided.
    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$", RegexOptions.CultureInvariant)]
    private static partial Regex CanonicalIdPattern();

    // As many digits as `numeric(18, 4)` keeps, with a point, and a sign, but nothing
    // else, such as an exponent, a group separator, or a locale's decimal comma.
    [GeneratedRegex(@"^-?[0-9]{1,14}(\.[0-9]{1,4})?$", RegexOptions.CultureInvariant)]
    private static partial Regex MeasurePattern();
}

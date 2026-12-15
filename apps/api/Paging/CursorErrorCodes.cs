namespace B2cStarter.Api.Paging;

/// <summary>
/// The code of each error that a list's <c>cursor</c> can have, besides those that any
/// field can, in <see cref="B2cStarter.ServiceDefaults.FieldErrorCodes"/>. Every list's
/// cursor has the same, so that a client reads each list's refusal alike.
/// </summary>
internal static class CursorErrorCodes
{
    /// <summary>The cursor is from another list, or one with another sort, or other filters.</summary>
    public const string Mismatched = "mismatched";
}

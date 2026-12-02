using System.Buffers.Text;
using System.Linq.Expressions;
using System.Text.Json;
using Item = B2cStarter.Database.BusinessItem;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// Where a list goes on from: the last item's value of each field that the list is sorted
/// by, and which list it's from, as JSON, in base64url. A client treats it as opaque. It
/// isn't signed, since it says only where to go on from, in the caller's own team.
/// </summary>
/// <param name="List">The fingerprint of the list's sorts and filters.</param>
/// <param name="Values">The last item's values, in the order of the sorts.</param>
public sealed record BusinessItemCursor(string List, IReadOnlyList<JsonElement> Values)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    /// <summary>The cursor after the item, in the list.</summary>
    public static BusinessItemCursor After(
        Item item,
        string list,
        IEnumerable<BusinessItemSort> sorts
    ) => new(list, [.. sorts.Select(sort => sort.Field.Write(item))]);

    /// <summary>The cursor in <paramref name="text"/>, or nothing, if it isn't one.</summary>
    public static BusinessItemCursor? Parse(string text)
    {
        try
        {
            var cursor = JsonSerializer.Deserialize<BusinessItemCursor>(
                Base64Url.DecodeFromChars(text),
                JsonOptions
            );
            // JSON may leave out either.
            return cursor is { List: not null, Values: not null } ? cursor : null;
        }
        catch (Exception exception) when (exception is FormatException or JsonException)
        {
            return null;
        }
    }

    public override string ToString() =>
        Base64Url.EncodeToString(JsonSerializer.SerializeToUtf8Bytes(this, JsonOptions));

    /// <summary>
    /// Whether an item comes after this, in the order of the sorts, or nothing, if its
    /// values aren't ones that the sorts' fields can have.
    /// </summary>
    public Expression<Func<Item, bool>>? IsBefore(IReadOnlyList<BusinessItemSort> sorts)
    {
        ArgumentNullException.ThrowIfNull(sorts);

        if (Values.Count != sorts.Count)
        {
            return null;
        }

        // From the last sort outwards: after by one, or else equal by it, and after by the
        // ones that follow.
        var item = Expression.Parameter(typeof(Item), "item");
        Expression isAfter = Expression.Constant(false);
        for (var n = sorts.Count - 1; n >= 0; n--)
        {
            var (field, isDescending) = sorts[n];
            if (!field.TryRead(Values[n], out var value))
            {
                return null;
            }

            isAfter = Expression.OrElse(
                field.After(item, value, isDescending),
                Expression.AndAlso(field.EqualTo(item, value), isAfter)
            );
        }

        return Expression.Lambda<Func<Item, bool>>(isAfter, item);
    }
}

using System.Buffers.Text;
using System.Linq.Expressions;
using System.Text.Json;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// Where a list goes on from: the last entity's value of each field that the list is sorted
/// by, and which list it's from, as JSON, in base64url. A client treats it as opaque. It
/// isn't signed, since it says only where to go on from, in what the caller may read.
/// </summary>
/// <param name="List">The fingerprint of the list's sorts and filters.</param>
/// <param name="Values">The last entity's values, in the order of the sorts.</param>
public sealed record KeysetCursor(string List, IReadOnlyList<JsonElement> Values)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    /// <summary>The cursor after the entity, in the list.</summary>
    public static KeysetCursor After<TEntity>(
        TEntity entity,
        string list,
        IEnumerable<Sort<TEntity>> sorts
    ) => new(list, [.. sorts.Select(sort => sort.Field.Write(entity))]);

    /// <summary>The cursor in <paramref name="text"/>, or nothing, if it isn't one.</summary>
    public static KeysetCursor? Parse(string text)
    {
        try
        {
            var cursor = JsonSerializer.Deserialize<KeysetCursor>(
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
    /// Whether an entity comes after this, in the order of the sorts, or nothing, if its
    /// values aren't ones that the sorts' fields can have.
    /// </summary>
    public Expression<Func<TEntity, bool>>? IsBefore<TEntity>(IReadOnlyList<Sort<TEntity>> sorts)
    {
        ArgumentNullException.ThrowIfNull(sorts);

        if (Values.Count != sorts.Count)
        {
            return null;
        }

        // From the last sort outwards: after by one, or else equal by it, and after by the
        // ones that follow.
        var entity = Expression.Parameter(typeof(TEntity), "entity");
        Expression isAfter = Expression.Constant(false);
        for (var n = sorts.Count - 1; n >= 0; n--)
        {
            var (field, isDescending) = sorts[n];
            if (!field.TryRead(Values[n], out var value))
            {
                return null;
            }

            isAfter = Expression.OrElse(
                field.After(entity, value, isDescending),
                Expression.AndAlso(field.EqualTo(entity, value), isAfter)
            );
        }

        return Expression.Lambda<Func<TEntity, bool>>(isAfter, entity);
    }
}

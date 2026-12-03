using System.Linq.Expressions;
using System.Text.Json;
using System.Text.Json.Serialization;
using B2cStarter.Database;
using Item = B2cStarter.Database.BusinessItem;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// A field that a list can be sorted by. An empty field, which only a draft has, comes
/// after every value, and so first when descending, as PostgreSQL's own indexes order
/// nulls, so that one index serves both directions.
/// </summary>
public abstract class BusinessItemSortField(string name)
{
    /// <summary>What breaks every tie, which a caller doesn't name.</summary>
    public static readonly BusinessItemSortField Id = new SortField<Guid>("id", item => item.Id);

    /// <summary>The name of the field that says when an item was moved to the trash.</summary>
    public const string DeletedAtName = "deletedAt";

    private static readonly BusinessItemSortField[] Fields =
    [
        new SortField<string?>(BusinessItemFields.CanonicalIdField, item => item.CanonicalId),
        new SortField<string?>(BusinessItemFields.NameField, item => item.Name),
        new SortField<DateTimeOffset?>(BusinessItemFields.StartField, item => item.StartsAt),
        new SortField<DateTimeOffset?>(BusinessItemFields.EndField, item => item.EndsAt),
        new SortField<decimal?>(BusinessItemFields.MeasureField, item => item.Measure),
        new SortField<int?>(BusinessItemFields.RankField, item => item.Rank),
        new SortField<BusinessItemTier?>(
            BusinessItemFields.TierField,
            item => item.Tier,
            [BusinessItemTier.A, BusinessItemTier.B, BusinessItemTier.C]
        ),
        new SortField<bool>(BusinessItemFields.DraftField, item => item.IsDraft, [false, true]),
        new SortField<DateTimeOffset?>(DeletedAtName, item => item.DeletedAt),
    ];

    /// <summary>The name that a client knows it by, such as <c>start</c>.</summary>
    public string Name { get; } = name;

    /// <summary>The field with the name, if there is one.</summary>
    public static BusinessItemSortField? Find(string name) =>
        Fields.FirstOrDefault(field => field.Name == name);

    /// <summary>The item's value, as a cursor holds it.</summary>
    public abstract JsonElement Write(Item item);

    /// <summary>The value that a cursor holds, if it's one that the field can have.</summary>
    public abstract bool TryRead(JsonElement json, out object? value);

    /// <summary>
    /// The items, in the field's order, or <paramref name="ordered"/>, whose ties it breaks.
    /// </summary>
    public abstract IOrderedQueryable<Item> Order(
        IQueryable<Item> items,
        IOrderedQueryable<Item>? ordered,
        bool isDescending
    );

    /// <summary>Whether the item's value is this one.</summary>
    public abstract Expression EqualTo(ParameterExpression item, object? value);

    /// <summary>Whether the item's value comes after this one, in the direction.</summary>
    public abstract Expression After(ParameterExpression item, object? value, bool isDescending);
}

/// <param name="name">The name that a client knows it by.</param>
/// <param name="key">Its value.</param>
/// <param name="choices">
/// Each value it can have, in order, for a type that a query can't compare, such as an enum
/// that's stored by name.
/// </param>
internal sealed class SortField<T>(string name, Expression<Func<Item, T>> key, T[]? choices = null)
    : BusinessItemSortField(name)
{
    // An enum by its name, as the API writes it, and never as a number, which might name
    // no member.
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Converters = { new JsonStringEnumConverter(allowIntegerValues: false) },
    };

    private readonly Func<Item, T> _read = key.Compile();

    public override JsonElement Write(Item item) =>
        JsonSerializer.SerializeToElement(_read(item), JsonOptions);

    public override bool TryRead(JsonElement json, out object? value)
    {
        try
        {
            value = json.Deserialize<T>(JsonOptions);
        }
        catch (JsonException)
        {
            value = null;
            return false;
        }

        switch (value)
        {
            // PostgreSQL stores no null character, and so takes none.
            case string text when text.Contains('\0', StringComparison.Ordinal):
                return false;
            // PostgreSQL's `timestamptz` takes only UTC.
            case DateTimeOffset time:
                value = time.ToUniversalTime();
                return true;
            default:
                return true;
        }
    }

    public override IOrderedQueryable<Item> Order(
        IQueryable<Item> items,
        IOrderedQueryable<Item>? ordered,
        bool isDescending
    ) =>
        (ordered, isDescending) switch
        {
            (null, false) => items.OrderBy(key),
            (null, true) => items.OrderByDescending(key),
            (_, false) => ordered.ThenBy(key),
            (_, true) => ordered.ThenByDescending(key),
        };

    public override Expression EqualTo(ParameterExpression item, object? value) =>
        Expression.Equal(KeyOf(item), ValueOf(value));

    public override Expression After(ParameterExpression item, object? value, bool isDescending)
    {
        var isNull = default(T) is null
            ? Expression.Equal(KeyOf(item), ValueOf(null))
            : (Expression)Expression.Constant(false);
        return (value, isDescending) switch
        {
            // Nothing comes after no value, unless descending, when every value does.
            (null, false) => Expression.Constant(false),
            (null, true) => Expression.Not(isNull),
            (_, false) => Expression.OrElse(Beyond(item, value, isDescending), isNull),
            (_, true) => Beyond(item, value, isDescending),
        };
    }

    // Greater than the value, or less, when descending.
    private Expression Beyond(ParameterExpression item, object value, bool isDescending)
    {
        var itemKey = KeyOf(item);
        if (choices is not null)
        {
            var index = Array.IndexOf(choices, (T)value);
            var beyond = isDescending ? choices[..index] : choices[(index + 1)..];
            return beyond.Aggregate(
                (Expression)Expression.Constant(false),
                (any, choice) => Expression.OrElse(any, Expression.Equal(itemKey, ValueOf(choice)))
            );
        }

        // C# has no `>` for text, which EF translates from a comparison.
        var (left, right) =
            typeof(T) == typeof(string)
                ? (
                    Expression.Call(
                        typeof(string),
                        nameof(string.Compare),
                        null,
                        itemKey,
                        ValueOf(value)
                    ),
                    Expression.Constant(0)
                )
                : (itemKey, ValueOf(value));
        return isDescending
            ? Expression.LessThan(left, right)
            : Expression.GreaterThan(left, right);
    }

    private Expression KeyOf(ParameterExpression item) =>
        new ReplaceParameter(key.Parameters[0], item).Visit(key.Body);

    // As a member of an object, which EF sends as a parameter, so that each value reuses
    // the query's plan, unlike a constant, which it writes into the SQL.
    private static Expression ValueOf(object? value) =>
        value is null
            ? Expression.Constant(null, typeof(T))
            : Expression.Property(
                Expression.Constant(new Parameter((T)value)),
                nameof(Parameter.Value)
            );

    private sealed record Parameter(T Value);

    private sealed class ReplaceParameter(ParameterExpression from, ParameterExpression to)
        : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) =>
            node == from ? to : base.VisitParameter(node);
    }
}

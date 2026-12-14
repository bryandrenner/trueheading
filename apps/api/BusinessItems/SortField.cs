using System.Linq.Expressions;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// A field that a list can be sorted by. An empty field comes after every value, and so
/// first when descending, as PostgreSQL's own indexes order nulls, so that one index
/// serves both directions.
/// </summary>
public abstract class SortField<TEntity>(string name)
{
    /// <summary>The name that a client knows it by, such as <c>start</c>.</summary>
    public string Name { get; } = name;

    /// <summary>The entity's value, as a cursor holds it.</summary>
    public abstract JsonElement Write(TEntity entity);

    /// <summary>The value that a cursor holds, if it's one that the field can have.</summary>
    public abstract bool TryRead(JsonElement json, out object? value);

    /// <summary>
    /// The entities, in the field's order, or <paramref name="ordered"/>, whose ties it breaks.
    /// </summary>
    public abstract IOrderedQueryable<TEntity> Order(
        IQueryable<TEntity> entities,
        IOrderedQueryable<TEntity>? ordered,
        bool isDescending
    );

    /// <summary>Whether the entity's value is this one.</summary>
    public abstract Expression EqualTo(ParameterExpression entity, object? value);

    /// <summary>Whether the entity's value comes after this one, in the direction.</summary>
    public abstract Expression After(ParameterExpression entity, object? value, bool isDescending);
}

/// <param name="name">The name that a client knows it by.</param>
/// <param name="key">Its value.</param>
/// <param name="choices">
/// Each value it can have, in order, for a type that a query can't compare, such as an enum
/// that's stored by name.
/// </param>
public sealed class SortField<TEntity, TKey>(
    string name,
    Expression<Func<TEntity, TKey>> key,
    TKey[]? choices = null
) : SortField<TEntity>(name)
{
    // An enum by its name, as the API writes it, and never as a number, which might name
    // no member.
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Converters = { new JsonStringEnumConverter(allowIntegerValues: false) },
    };

    private readonly Func<TEntity, TKey> _read = key.Compile();

    public override JsonElement Write(TEntity entity) =>
        JsonSerializer.SerializeToElement(_read(entity), JsonOptions);

    public override bool TryRead(JsonElement json, out object? value)
    {
        try
        {
            value = json.Deserialize<TKey>(JsonOptions);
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

    public override IOrderedQueryable<TEntity> Order(
        IQueryable<TEntity> entities,
        IOrderedQueryable<TEntity>? ordered,
        bool isDescending
    ) =>
        (ordered, isDescending) switch
        {
            (null, false) => entities.OrderBy(key),
            (null, true) => entities.OrderByDescending(key),
            (_, false) => ordered.ThenBy(key),
            (_, true) => ordered.ThenByDescending(key),
        };

    public override Expression EqualTo(ParameterExpression entity, object? value) =>
        Expression.Equal(KeyOf(entity), ValueOf(value));

    public override Expression After(ParameterExpression entity, object? value, bool isDescending)
    {
        var isNull = default(TKey) is null
            ? Expression.Equal(KeyOf(entity), ValueOf(null))
            : (Expression)Expression.Constant(false);
        return (value, isDescending) switch
        {
            // Nothing comes after no value, unless descending, when every value does.
            (null, false) => Expression.Constant(false),
            (null, true) => Expression.Not(isNull),
            (_, false) => Expression.OrElse(Beyond(entity, value, isDescending), isNull),
            (_, true) => Beyond(entity, value, isDescending),
        };
    }

    // Greater than the value, or less, when descending.
    private Expression Beyond(ParameterExpression entity, object value, bool isDescending)
    {
        var entityKey = KeyOf(entity);
        if (choices is not null)
        {
            var index = Array.IndexOf(choices, (TKey)value);
            var beyond = isDescending ? choices[..index] : choices[(index + 1)..];
            return beyond.Aggregate(
                (Expression)Expression.Constant(false),
                (any, choice) =>
                    Expression.OrElse(any, Expression.Equal(entityKey, ValueOf(choice)))
            );
        }

        // C# has no `>` for text, which EF translates from a comparison.
        var (left, right) =
            typeof(TKey) == typeof(string)
                ? (
                    Expression.Call(
                        typeof(string),
                        nameof(string.Compare),
                        null,
                        entityKey,
                        ValueOf(value)
                    ),
                    Expression.Constant(0)
                )
                : (entityKey, ValueOf(value));
        return isDescending
            ? Expression.LessThan(left, right)
            : Expression.GreaterThan(left, right);
    }

    private Expression KeyOf(ParameterExpression entity) =>
        new ReplaceParameter(key.Parameters[0], entity).Visit(key.Body);

    // As a member of an object, which EF sends as a parameter, so that each value reuses
    // the query's plan, unlike a constant, which it writes into the SQL.
    private static Expression ValueOf(object? value) =>
        value is null
            ? Expression.Constant(null, typeof(TKey))
            : Expression.Property(
                Expression.Constant(new Parameter((TKey)value)),
                nameof(Parameter.Value)
            );

    private sealed record Parameter(TKey Value);

    private sealed class ReplaceParameter(ParameterExpression from, ParameterExpression to)
        : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) =>
            node == from ? to : base.VisitParameter(node);
    }
}

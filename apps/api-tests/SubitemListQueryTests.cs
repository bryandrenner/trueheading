using B2cStarter.Api.Subitems;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>
/// What a list of a business item's subitems may be asked for, before it reaches the
/// database. The database tests show what each finds.
/// </summary>
public sealed class SubitemListQueryTests
{
    private static readonly Guid BusinessItemId = Guid.CreateVersion7(TestTokens.Now);

    [Fact]
    public void TryParse_OfNothing_IsTheDefaultPage()
    {
        Assert.True(
            SubitemListQuery.TryParse(BusinessItemId, new(), out var query, out var errors)
        );

        Assert.Empty(errors);
        Assert.Equal(SubitemListQuery.DefaultLimit, query.Limit);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(SubitemListQuery.MaxLimit)]
    public void TryParse_OfALimitInRange_KeepsIt(int limit)
    {
        Assert.True(
            SubitemListQuery.TryParse(BusinessItemId, new() { Limit = limit }, out var query, out _)
        );

        Assert.Equal(limit, query.Limit);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(SubitemListQuery.MaxLimit + 1)]
    public void TryParse_OfALimitOutOfRange_IsInvalid(int limit)
    {
        Assert.False(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Limit = limit },
                out _,
                out var errors
            )
        );

        Assert.Equal([("limit", "invalid")], errors.Select(e => (e.Field, e.Code)));
    }

    [Theory]
    [InlineData("month", new[] { "month", "id" })]
    // The ID breaks ties in the last one's direction.
    [InlineData("-month", new[] { "-month", "-id" })]
    [InlineData("-updatedAt", new[] { "-updatedAt", "-id" })]
    [InlineData("-deletedAt", new[] { "-deletedAt", "-id" })]
    public void ParseSort_OfMonthOrWhenItChangedOrWasDeleted_EndsWithTheId(
        string text,
        string[] expected
    ) => Assert.Equal(expected, SubitemSort.Parse(text)?.Select(sort => sort.ToString()));

    // Only what the pages list subitems by, until another page needs another.
    [Theory]
    [InlineData("")]
    [InlineData("id")]
    [InlineData("name")]
    [InlineData("canonicalId")]
    [InlineData("Month")]
    [InlineData("month,-month")]
    public void ParseSort_OfAnythingElse_IsNothing(string text) =>
        Assert.Null(SubitemSort.Parse(text));

    [Fact]
    public void TryParse_OfAnotherSort_IsInvalid()
    {
        Assert.False(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Sort = "name" },
                out _,
                out var errors
            )
        );

        Assert.Equal([("sort", "invalid")], errors.Select(e => (e.Field, e.Code)));
    }

    [Fact]
    public void Cursor_IsOpaque_InBase64Url_AndReadByTheListItCameFrom()
    {
        var cursor = CursorAfterMarch(BusinessItemId, new() { Sort = "-month" });

        Assert.Matches("^[A-Za-z0-9_-]+$", cursor);
        Assert.True(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Sort = "-month", Cursor = cursor },
                out _,
                out var errors
            )
        );
        Assert.Empty(errors);
    }

    [Fact]
    public void Cursor_FromAnotherBusinessItemsList_IsMismatched()
    {
        var cursor = CursorAfterMarch(Guid.CreateVersion7(TestTokens.Now), new());

        Assert.False(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Cursor = cursor },
                out _,
                out var errors
            )
        );

        Assert.Equal([("cursor", "mismatched")], errors.Select(e => (e.Field, e.Code)));
    }

    [Theory]
    [InlineData("-month", null)]
    [InlineData(null, "march-delivery")]
    public void Cursor_FromAnotherSortOrFilter_IsMismatched(string? sort, string? canonicalId)
    {
        var cursor = CursorAfterMarch(BusinessItemId, new());

        Assert.False(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new()
                {
                    Sort = sort,
                    CanonicalId = canonicalId,
                    Cursor = cursor,
                },
                out _,
                out var errors
            )
        );

        Assert.Equal([("cursor", "mismatched")], errors.Select(e => (e.Field, e.Code)));
    }

    // Since the drafts and the finished subitems are other lists.
    [Fact]
    public void Cursor_FromTheDrafts_IsMismatched_InTheFinishedSubitems()
    {
        var cursor = CursorAfterMarch(BusinessItemId, new() { Draft = true });

        Assert.False(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Draft = false, Cursor = cursor },
                out _,
                out var errors
            )
        );

        Assert.Equal([("cursor", "mismatched")], errors.Select(e => (e.Field, e.Code)));
    }

    // Since the trash and the finished subitems are other lists.
    [Fact]
    public void Cursor_FromTheTrash_IsMismatched_OutsideIt()
    {
        var cursor = CursorAfterMarch(BusinessItemId, new() { Trashed = true });

        Assert.False(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Cursor = cursor },
                out _,
                out var errors
            )
        );

        Assert.Equal([("cursor", "mismatched")], errors.Select(e => (e.Field, e.Code)));
    }

    // Outside the trash, a list without `draft` is the list of finished subitems.
    [Fact]
    public void Cursor_OutsideTheTrash_IsTheSameList_WithDraftFalseOrLeftOut()
    {
        var cursor = CursorAfterMarch(BusinessItemId, new());

        Assert.True(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new() { Draft = false, Cursor = cursor },
                out _,
                out var errors
            )
        );
        Assert.Empty(errors);
    }

    // As its collation does, and as the default sort is the same sort when named.
    [Fact]
    public void Cursor_IgnoresTheCaseOfTheCanonicalIdFilter_AndANamedDefaultSort()
    {
        var cursor = CursorAfterMarch(BusinessItemId, new() { CanonicalId = "march-delivery" });

        Assert.True(
            SubitemListQuery.TryParse(
                BusinessItemId,
                new()
                {
                    CanonicalId = "MARCH-DELIVERY",
                    Sort = "month",
                    Cursor = cursor,
                },
                out _,
                out _
            )
        );
    }

    private static string CursorAfterMarch(Guid businessItemId, SubitemListRequest request)
    {
        Assert.True(SubitemListQuery.TryParse(businessItemId, request, out var query, out _));
        return query.CursorAfter(March(businessItemId)).ToString();
    }

    private static Subitem March(Guid businessItemId) =>
        new()
        {
            Id = Guid.CreateVersion7(TestTokens.Now),
            TeamId = Guid.CreateVersion7(TestTokens.Now),
            BusinessItemId = businessItemId,
            CanonicalId = "march-delivery",
            IsDraft = false,
            Name = "March delivery",
            Month = new DateOnly(2027, 3, 1),
            CreatedAt = TestTokens.Now,
            CreatedBy = Guid.CreateVersion7(TestTokens.Now),
            UpdatedAt = TestTokens.Now,
            UpdatedBy = Guid.CreateVersion7(TestTokens.Now),
        };
}

using B2cStarter.Api.BusinessItems;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>
/// What a list of BusinessItems may be asked for, before it reaches the database. The
/// database tests show what each finds.
/// </summary>
public sealed class BusinessItemListQueryTests
{
    [Fact]
    public void TryParse_OfNothing_IsTheDefaultPage()
    {
        Assert.True(BusinessItemListQuery.TryParse(new(), out var query, out var errors));

        Assert.Empty(errors);
        Assert.Equal(BusinessItemListQuery.DefaultLimit, query.Limit);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(BusinessItemListQuery.MaxLimit)]
    public void TryParse_OfALimitInRange_KeepsIt(int limit)
    {
        Assert.True(BusinessItemListQuery.TryParse(new() { Limit = limit }, out var query, out _));

        Assert.Equal(limit, query.Limit);
    }

    [Fact]
    public void TryParse_WithAMistakeInEachParameter_IsAnErrorOfEach()
    {
        var request = new BusinessItemListRequest
        {
            Limit = 0,
            Tier = "D",
            Sort = "notes",
        };

        Assert.False(BusinessItemListQuery.TryParse(request, out var query, out var errors));

        Assert.Null(query);
        Assert.Equal(
            [("limit", "invalid"), ("sort", "invalid"), ("tier", "invalid")],
            errors.Select(error => (error.Field, error.Code)).Order()
        );
    }

    [Theory]
    [InlineData("canonicalId", new[] { "canonicalId", "id" })]
    [InlineData("-start,name", new[] { "-start", "name", "id" })]
    // The ID breaks ties in the last one's direction.
    [InlineData("tier,-rank", new[] { "tier", "-rank", "-id" })]
    [InlineData("-deletedAt", new[] { "-deletedAt", "-id" })]
    [InlineData("-updatedAt", new[] { "-updatedAt", "-id" })]
    [InlineData("createdAt", new[] { "createdAt", "id" })]
    public void ParseSort_OfFields_EndsWithTheId(string text, string[] expected) =>
        Assert.Equal(expected, BusinessItemSort.Parse(text)?.Select(sort => sort.ToString()));

    [Theory]
    [InlineData("")]
    [InlineData("-")]
    [InlineData("notes")]
    [InlineData("id")]
    [InlineData("Name")]
    [InlineData("name,")]
    [InlineData("name, start")]
    [InlineData("--name")]
    [InlineData("name,-name")]
    // Since a list has either drafts or finished items.
    [InlineData("draft")]
    public void ParseSort_OfAnythingElse_IsNothing(string text) =>
        Assert.Null(BusinessItemSort.Parse(text));

    [Fact]
    public void Cursor_IsOpaque_InBase64Url_AndReadByTheListItCameFrom()
    {
        var request = new BusinessItemListRequest { Sort = "tier,-measure" };
        Assert.True(BusinessItemListQuery.TryParse(request, out var query, out _));

        var cursor = query.CursorAfter(Widget()).ToString();

        Assert.Matches("^[A-Za-z0-9_-]+$", cursor);
        Assert.True(
            BusinessItemListQuery.TryParse(
                new() { Sort = "tier,-measure", Cursor = cursor },
                out _,
                out _
            )
        );
        Assert.False(
            BusinessItemListQuery.TryParse(
                new() { Sort = "tier,measure", Cursor = cursor },
                out _,
                out var errors
            )
        );
        Assert.Equal("mismatched", Assert.Single(errors).Code);
    }

    // As its collation does, so that a client may ask for either.
    [Fact]
    public void Cursor_IgnoresTheCaseOfTheCanonicalIdFilter()
    {
        Assert.True(
            BusinessItemListQuery.TryParse(new() { CanonicalId = "widget" }, out var query, out _)
        );
        var cursor = query.CursorAfter(Widget()).ToString();

        Assert.True(
            BusinessItemListQuery.TryParse(
                new() { CanonicalId = "WIDGET", Cursor = cursor },
                out _,
                out _
            )
        );
    }

    // So that a page of the trash can't continue the other items, or the reverse.
    [Fact]
    public void Cursor_FromTheTrash_IsMismatchedOutsideIt()
    {
        Assert.True(BusinessItemListQuery.TryParse(new() { Trashed = true }, out var query, out _));
        var cursor = query.CursorAfter(Widget()).ToString();

        Assert.False(
            BusinessItemListQuery.TryParse(new() { Cursor = cursor }, out _, out var errors)
        );

        Assert.Equal("mismatched", Assert.Single(errors).Code);
    }

    // Since the trash's items are listed only when asked for.
    [Fact]
    public void Cursor_OfTrashedFalse_IsTheListWithoutIt()
    {
        Assert.True(BusinessItemListQuery.TryParse(new(), out var query, out _));
        var cursor = query.CursorAfter(Widget()).ToString();

        Assert.True(
            BusinessItemListQuery.TryParse(new() { Trashed = false, Cursor = cursor }, out _, out _)
        );
    }

    private static BusinessItem Widget() =>
        BusinessItem.Create(
            Guid.CreateVersion7(TestTokens.Now),
            Guid.CreateVersion7(TestTokens.Now),
            BusinessItemContent.Parse(
                new BusinessItemFields(
                    CanonicalId: "widget",
                    Name: "Widget",
                    Start: TestTokens.Now,
                    End: TestTokens.Now,
                    Measure: "12.5",
                    Rank: 1,
                    Tier: "B",
                    Notes: null,
                    Draft: false
                )
            ),
            new BusinessItemWrite(TestTokens.Now, Guid.CreateVersion7(TestTokens.Now), null)
        );
}

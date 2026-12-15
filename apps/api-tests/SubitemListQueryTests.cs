using B2cStarter.Api.Subitems;

namespace B2cStarter.Api.Tests;

/// <summary>
/// What a list of a business item's subitems may be asked for, before it reaches the
/// database. The database tests show what each finds.
/// </summary>
public sealed class SubitemListQueryTests
{
    [Fact]
    public void TryParse_OfNothing_IsTheDefaultPage()
    {
        Assert.True(SubitemListQuery.TryParse(new(), out var query, out var errors));

        Assert.Empty(errors);
        Assert.Equal(SubitemListQuery.DefaultLimit, query.Limit);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(SubitemListQuery.MaxLimit)]
    public void TryParse_OfALimitInRange_KeepsIt(int limit)
    {
        Assert.True(SubitemListQuery.TryParse(new() { Limit = limit }, out var query, out _));

        Assert.Equal(limit, query.Limit);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(SubitemListQuery.MaxLimit + 1)]
    public void TryParse_OfALimitOutOfRange_IsInvalid(int limit)
    {
        Assert.False(SubitemListQuery.TryParse(new() { Limit = limit }, out _, out var errors));

        Assert.Equal([("limit", "invalid")], errors.Select(e => (e.Field, e.Code)));
    }
}

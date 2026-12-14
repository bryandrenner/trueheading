using B2cStarter.Api.BusinessItems;

namespace B2cStarter.Api.Tests;

/// <summary>
/// A client may hold a cursor across a release of the API, so these were each issued by an
/// earlier one, before its paging was shared between entities.
/// </summary>
public sealed class BusinessItemCursorTests
{
    [Theory]
    [InlineData(
        null,
        "eyJsaXN0IjoiZDQ3YjQyY2ZmNzFkNGM4ZiIsInZhbHVlcyI6WyJ3aWRnZXQiLCIwMTk4ZjFhMi03YjNjLTdkNGUtOGY1MC02YTdiOGM5ZDBlMzAiXX0"
    )]
    [InlineData(
        "tier,-measure",
        "eyJsaXN0IjoiNDZmODQ4ZGRlMDg0OTk2NCIsInZhbHVlcyI6WyJCIiwxMi41LCIwMTk4ZjFhMi03YjNjLTdkNGUtOGY1MC02YTdiOGM5ZDBlMzAiXX0"
    )]
    // After a draft, whose fields are empty.
    [InlineData(
        "-start,name,draft",
        "eyJsaXN0IjoiNjdmMjRiN2RmMjdkNjBjMiIsInZhbHVlcyI6W251bGwsbnVsbCx0cnVlLCIwMTk4ZjFhMi03YjNjLTdkNGUtOGY1MC02YTdiOGM5ZDBlMzAiXX0"
    )]
    public void TryParse_OfACursorFromAnEarlierRelease_TakesIt(string? sort, string cursor)
    {
        Assert.True(
            BusinessItemListQuery.TryParse(
                new() { Sort = sort, Cursor = cursor },
                out _,
                out var errors
            )
        );

        Assert.Empty(errors);
    }
}

using B2cStarter.Database;

namespace B2cStarter.Database.Tests;

/// <summary>What an update changes of a BusinessItem, and what it can't.</summary>
public sealed class BusinessItemTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 2, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Create_IsTheFirstVersion() => Assert.Equal(1, NewItem().Version);

    [Fact]
    public void Update_TakesTheContent_AndTheNextVersion_AndKeepsWhoCreatedIt()
    {
        var item = NewItem();
        var (createdBy, createdAt, id) = (item.CreatedBy, item.CreatedAt, item.Id);
        var write = new BusinessItemWrite(
            Now.AddHours(1),
            Guid.CreateVersion7(Now),
            "Mac · Safari"
        );

        item.Update(Content("widget", name: "Edited"), write);

        Assert.Equal("Edited", item.Name);
        Assert.Equal(2, item.Version);
        Assert.Equal(
            (write.At, write.By, write.Device),
            (item.UpdatedAt, item.UpdatedBy, item.UpdatedDevice)
        );
        Assert.Equal((createdBy, createdAt, id), (item.CreatedBy, item.CreatedAt, item.Id));
    }

    [Fact]
    public void Update_WithAnotherCanonicalId_IsABug()
    {
        var item = NewItem();

        Assert.Throws<ArgumentException>(() =>
            item.Update(
                Content("gadget", name: "Edited"),
                new BusinessItemWrite(Now, item.CreatedBy, null)
            )
        );

        Assert.Equal(("Widget", 1), (item.Name, item.Version));
    }

    private static BusinessItem NewItem() =>
        BusinessItem.Create(
            Guid.CreateVersion7(Now),
            Guid.CreateVersion7(Now),
            Content("widget", name: "Widget"),
            new BusinessItemWrite(Now, Guid.CreateVersion7(Now), "iPhone · Safari")
        );

    private static BusinessItemContent Content(string canonicalId, string name) =>
        BusinessItemContent.Parse(
            new BusinessItemFields(
                CanonicalId: canonicalId,
                Name: name,
                Start: null,
                End: null,
                Measure: null,
                Rank: null,
                Tier: null,
                Notes: null,
                Draft: true
            )
        );
}

using B2cStarter.Database;

namespace B2cStarter.Database.Tests;

/// <summary>
/// What an update, a trashing, and a restoring change of a BusinessItem, and what they can't.
/// </summary>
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

    [Theory]
    [InlineData("gadget")]
    [InlineData(null)]
    public void Update_OfADraft_ChangesItsCanonicalId_OrLeavesItOut(string? canonicalId)
    {
        var item = NewItem();

        item.Update(
            Content(canonicalId, name: "Edited"),
            new BusinessItemWrite(Now, item.CreatedBy, null)
        );

        Assert.Equal((canonicalId, "Edited", 2), (item.CanonicalId, item.Name, item.Version));
    }

    // As finishing a draft may set it.
    [Fact]
    public void Update_ThatFinishesADraft_ChangesItsCanonicalId()
    {
        var item = NewItem();

        item.Update(Finished("gadget"), new BusinessItemWrite(Now, item.CreatedBy, null));

        Assert.Equal(("gadget", false), (item.CanonicalId, item.IsDraft));
    }

    [Fact]
    public void Update_OfAFinishedItem_WithAnotherCanonicalId_IsABug()
    {
        var item = NewItem();
        item.Update(Finished("widget"), new BusinessItemWrite(Now, item.CreatedBy, null));

        Assert.Throws<ArgumentException>(() =>
            item.Update(Finished("gadget"), new BusinessItemWrite(Now, item.CreatedBy, null))
        );

        Assert.Equal(("widget", 2), (item.CanonicalId, item.Version));
    }

    [Fact]
    public void Create_IsNotInTheTrash()
    {
        var item = NewItem();

        Assert.Null(item.DeletedAt);
        Assert.False(item.IsInTrash);
    }

    [Fact]
    public void Trash_MovesItToTheTrash_AsTheNextVersion_KeepingItsContent()
    {
        var item = NewItem();
        var write = new BusinessItemWrite(
            Now.AddHours(1),
            Guid.CreateVersion7(Now),
            "Mac · Safari"
        );

        item.Trash(write);

        Assert.True(item.IsInTrash);
        Assert.Equal(write.At, item.DeletedAt);
        Assert.Equal(2, item.Version);
        Assert.Equal(
            (write.At, write.By, write.Device),
            (item.UpdatedAt, item.UpdatedBy, item.UpdatedDevice)
        );
        Assert.Equal(("widget", "Widget"), (item.CanonicalId, item.Name));
    }

    [Fact]
    public void Restore_BringsItBackAsItWas_AsTheNextVersion()
    {
        var item = NewItem();
        item.Trash(new BusinessItemWrite(Now.AddHours(1), item.CreatedBy, null));
        var write = new BusinessItemWrite(
            Now.AddHours(2),
            Guid.CreateVersion7(Now),
            "Mac · Safari"
        );

        item.Restore(write);

        Assert.False(item.IsInTrash);
        Assert.Null(item.DeletedAt);
        Assert.Equal(3, item.Version);
        Assert.Equal(
            (write.At, write.By, write.Device),
            (item.UpdatedAt, item.UpdatedBy, item.UpdatedDevice)
        );
        Assert.Equal(("widget", "Widget"), (item.CanonicalId, item.Name));
    }

    [Fact]
    public void Trash_InTheTrash_IsABug()
    {
        var item = NewItem();
        var trashedAt = Now.AddHours(1);
        item.Trash(new BusinessItemWrite(trashedAt, item.CreatedBy, null));

        Assert.Throws<InvalidOperationException>(() =>
            item.Trash(new BusinessItemWrite(Now.AddHours(2), item.CreatedBy, null))
        );

        Assert.Equal((trashedAt, 2), (item.DeletedAt, item.Version));
    }

    [Fact]
    public void Restore_OutOfTheTrash_IsABug()
    {
        var item = NewItem();

        Assert.Throws<InvalidOperationException>(() =>
            item.Restore(new BusinessItemWrite(Now, item.CreatedBy, null))
        );

        Assert.Equal(1, item.Version);
    }

    [Fact]
    public void RestoreAsDraft_BringsItBackAsADraft_WithItsContent_AsTheNextVersion()
    {
        var item = NewFinishedItem();
        item.Trash(new BusinessItemWrite(Now.AddHours(1), item.CreatedBy, null));
        var write = new BusinessItemWrite(
            Now.AddHours(2),
            Guid.CreateVersion7(Now),
            "Mac · Safari"
        );

        item.RestoreAsDraft(write);

        Assert.False(item.IsInTrash);
        Assert.True(item.IsDraft);
        Assert.Equal(3, item.Version);
        Assert.Equal(
            (write.At, write.By, write.Device),
            (item.UpdatedAt, item.UpdatedBy, item.UpdatedDevice)
        );
        Assert.Equal(("widget", "Widget"), (item.CanonicalId, item.Name));
    }

    [Fact]
    public void RestoreAsDraft_OutOfTheTrash_IsABug()
    {
        var item = NewFinishedItem();

        Assert.Throws<InvalidOperationException>(() =>
            item.RestoreAsDraft(new BusinessItemWrite(Now, item.CreatedBy, null))
        );

        Assert.Equal((1, false), (item.Version, item.IsDraft));
    }

    [Fact]
    public void Update_InTheTrash_IsABug()
    {
        var item = NewItem();
        item.Trash(new BusinessItemWrite(Now.AddHours(1), item.CreatedBy, null));

        Assert.Throws<InvalidOperationException>(() =>
            item.Update(
                Content("widget", name: "Edited"),
                new BusinessItemWrite(Now.AddHours(2), item.CreatedBy, null)
            )
        );

        Assert.Equal(("Widget", 2), (item.Name, item.Version));
    }

    private static BusinessItem NewItem() =>
        BusinessItem.Create(
            Guid.CreateVersion7(Now),
            Guid.CreateVersion7(Now),
            Content("widget", name: "Widget"),
            new BusinessItemWrite(Now, Guid.CreateVersion7(Now), "iPhone · Safari")
        );

    private static BusinessItem NewFinishedItem() =>
        BusinessItem.Create(
            Guid.CreateVersion7(Now),
            Guid.CreateVersion7(Now),
            Finished("widget"),
            new BusinessItemWrite(Now, Guid.CreateVersion7(Now), "iPhone · Safari")
        );

    // A draft's, which may leave out every field.
    private static BusinessItemContent Content(string? canonicalId, string name) =>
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

    // A finished item's, which has every field but its notes.
    private static BusinessItemContent Finished(string canonicalId) =>
        BusinessItemContent.Parse(
            new BusinessItemFields(
                CanonicalId: canonicalId,
                Name: "Widget",
                Start: Now,
                End: Now.AddHours(1),
                Measure: "12.5",
                Rank: 1,
                Tier: "B",
                Notes: null,
                Draft: false
            )
        );
}

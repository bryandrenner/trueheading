using B2cStarter.Database;

namespace B2cStarter.Database.Tests;

/// <summary>
/// What creating a subitem records of it, and of its business item, and what changing it
/// records.
/// </summary>
public sealed class SubitemTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Create_IsAFinishedSubitem_OfTheBusinessItem_InItsTeam_InItsFirstVersion()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var id = Guid.CreateVersion7(Now);

        var subitem = Subitem.Create(id, businessItem, Content(), WriteBy(businessItem));

        Assert.Equal(id, subitem.Id);
        Assert.Equal(
            (businessItem.TeamId, businessItem.Id),
            (subitem.TeamId, subitem.BusinessItemId)
        );
        Assert.Equal(
            ("march-delivery", "March delivery", new DateOnly(2027, 3, 1)),
            (subitem.CanonicalId, subitem.Name, subitem.Month)
        );
        Assert.False(subitem.IsDraft);
        Assert.Null(subitem.DeletedAt);
        Assert.Equal(1, subitem.Version);
    }

    [Fact]
    public void Create_RecordsWhoWroteIt_WhenAndOnWhatDevice_AsBothCreatedAndUpdated()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var write = WriteBy(businessItem);

        var subitem = Subitem.Create(Guid.CreateVersion7(Now), businessItem, Content(), write);

        Assert.Equal(
            (write.At, write.By, write.Device),
            (subitem.CreatedAt, subitem.CreatedBy, subitem.CreatedDevice)
        );
        Assert.Equal(
            (write.At, write.By, write.Device),
            (subitem.UpdatedAt, subitem.UpdatedBy, subitem.UpdatedDevice)
        );
    }

    [Fact]
    public void Update_TakesTheContent_AndTheNextVersion_AndKeepsWhoCreatedIt()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var subitem = Subitem.Create(
            Guid.CreateVersion7(Now),
            businessItem,
            Content(),
            WriteBy(businessItem)
        );
        var (createdBy, createdAt, createdDevice) = (
            subitem.CreatedBy,
            subitem.CreatedAt,
            subitem.CreatedDevice
        );
        var write = new SubitemWrite(Now.AddHours(2), Guid.CreateVersion7(Now), "iPhone · Safari");

        subitem.Update(Content(name: "Late March delivery", month: "2027-04"), write);

        Assert.Equal(
            ("march-delivery", "Late March delivery", new DateOnly(2027, 4, 1), 2),
            (subitem.CanonicalId, subitem.Name, subitem.Month, subitem.Version)
        );
        Assert.Equal(
            (write.At, write.By, write.Device),
            (subitem.UpdatedAt, subitem.UpdatedBy, subitem.UpdatedDevice)
        );
        Assert.Equal(
            (createdBy, createdAt, createdDevice),
            (subitem.CreatedBy, subitem.CreatedAt, subitem.CreatedDevice)
        );
    }

    [Fact]
    public void Update_OfAFinishedSubitem_WithAnotherCanonicalId_IsABug()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var subitem = Subitem.Create(
            Guid.CreateVersion7(Now),
            businessItem,
            Content(),
            WriteBy(businessItem)
        );

        Assert.Throws<ArgumentException>(() =>
            subitem.Update(Content(canonicalId: "april-delivery"), WriteBy(businessItem))
        );

        Assert.Equal(("march-delivery", 1), (subitem.CanonicalId, subitem.Version));
    }

    [Fact]
    public void Create_OfADraft_IsADraft()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));

        var subitem = Subitem.Create(
            Guid.CreateVersion7(Now),
            businessItem,
            Content(canonicalId: null, name: null, draft: true),
            WriteBy(businessItem)
        );

        Assert.True(subitem.IsDraft);
        Assert.Equal(
            (null, null, new DateOnly(2027, 3, 1)),
            (subitem.CanonicalId, subitem.Name, subitem.Month)
        );
    }

    [Theory]
    [InlineData("april-delivery")]
    [InlineData(null)]
    public void Update_OfADraft_ChangesItsCanonicalId_OrLeavesItOut(string? canonicalId)
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var subitem = Subitem.Create(
            Guid.CreateVersion7(Now),
            businessItem,
            Content(draft: true),
            WriteBy(businessItem)
        );

        subitem.Update(Content(canonicalId: canonicalId, draft: true), WriteBy(businessItem));

        Assert.Equal(
            (canonicalId, true, 2),
            (subitem.CanonicalId, subitem.IsDraft, subitem.Version)
        );
    }

    [Fact]
    public void Update_ThatFinishesADraft_ChangesItsCanonicalId()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var subitem = Subitem.Create(
            Guid.CreateVersion7(Now),
            businessItem,
            Content(canonicalId: null, draft: true),
            WriteBy(businessItem)
        );

        subitem.Update(Content(canonicalId: "april-delivery"), WriteBy(businessItem));

        Assert.Equal(("april-delivery", false), (subitem.CanonicalId, subitem.IsDraft));
    }

    [Fact]
    public void Update_ThatSavesAFinishedSubitemAsADraft_KeepsItsCanonicalId()
    {
        var businessItem = BusinessItemOf(teamId: Guid.CreateVersion7(Now));
        var subitem = Subitem.Create(
            Guid.CreateVersion7(Now),
            businessItem,
            Content(),
            WriteBy(businessItem)
        );

        subitem.Update(Content(name: null, draft: true), WriteBy(businessItem));

        Assert.Equal(
            ("march-delivery", null, true, 2),
            (subitem.CanonicalId, subitem.Name, subitem.IsDraft, subitem.Version)
        );
    }

    private static SubitemContent Content(
        string? canonicalId = "march-delivery",
        string? name = "March delivery",
        string? month = "2027-03",
        bool draft = false
    ) => SubitemContent.Parse(new SubitemFields(canonicalId, name, month, draft));

    private static SubitemWrite WriteBy(BusinessItem businessItem) =>
        new(Now.AddHours(1), businessItem.CreatedBy, "Mac · Safari");

    private static BusinessItem BusinessItemOf(Guid teamId) =>
        BusinessItem.Create(
            Guid.CreateVersion7(Now),
            teamId,
            BusinessItemContent.Parse(
                new BusinessItemFields("widget", null, null, null, null, null, null, null, true)
            ),
            new BusinessItemWrite(Now, Guid.CreateVersion7(Now), null)
        );
}

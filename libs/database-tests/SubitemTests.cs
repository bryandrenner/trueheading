using B2cStarter.Database;

namespace B2cStarter.Database.Tests;

/// <summary>What creating a subitem records of it, and of its business item.</summary>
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

    private static SubitemContent Content() =>
        SubitemContent.Parse(new SubitemFields("march-delivery", "March delivery", "2027-03"));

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

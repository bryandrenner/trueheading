namespace B2cStarter.AppHost.Tests;

/// <summary>
/// A clone's slot, which moves the AppHost's fixed ports and volume so that clones run side
/// by side. It needs no AppHost, though its tests run beside the cross-host tests.
/// </summary>
public sealed class CloneSlotTests : IDisposable
{
    private readonly DirectoryInfo _root = Directory.CreateTempSubdirectory("clone-slot-");

    public void Dispose() => _root.Delete(recursive: true);

    [Fact]
    public void SlotZero_KeepsThePortsAndVolumeAsNamed()
    {
        var slot = CloneSlot.First;

        Assert.Equal(8025, slot.Port(8025));
        Assert.Equal("b2c-starter-postgres-data", slot.PostgresVolume);
    }

    // The same values as clone-slot.test.ts, in tools/commands/, so that the two stay in
    // step.
    [Fact]
    public void LaterSlot_MovesEachPort_AndHasAVolumeOfItsOwn()
    {
        var slot = new CloneSlot(2);

        Assert.Equal(7220, slot.Port(7200));
        Assert.Equal(8045, slot.Port(8025));
        Assert.Equal("b2c-starter-2-postgres-data", slot.PostgresVolume);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(10)]
    public void SlotOutOfRange_IsRefused(int number) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => new CloneSlot(number));

    [Fact]
    public void ReadFrom_ReadsTheClonesFile()
    {
        WriteCloneFile("""{ "slot": 4 }""");

        Assert.Equal(new CloneSlot(4), CloneSlot.ReadFrom(_root.FullName));
    }

    [Fact]
    public void ReadFrom_WithoutAFile_IsSlotZero() =>
        Assert.Equal(CloneSlot.First, CloneSlot.ReadFrom(_root.FullName));

    [Theory]
    [InlineData("""{ "slot": 10 }""")]
    [InlineData("""{ "slot": "1" }""")]
    [InlineData("""{ "slot": 1.5 }""")]
    [InlineData("{}")]
    [InlineData("[]")]
    [InlineData("slot: 1")]
    public void ReadFrom_AFileWithoutASlot_NamesTheFix(string text)
    {
        WriteCloneFile(text);

        var refusal = Assert.Throws<InvalidOperationException>(() =>
            CloneSlot.ReadFrom(_root.FullName)
        );
        Assert.Contains("mise prep-host", refusal.Message, StringComparison.Ordinal);
    }

    private void WriteCloneFile(string text) =>
        File.WriteAllText(Path.Combine(_root.FullName, CloneSlot.FileName), text);
}

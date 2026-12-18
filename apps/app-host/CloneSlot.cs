using System.Text.Json;

namespace B2cStarter.AppHost;

/// <summary>
/// This clone's slot on the workstation, which lets clones of the repository run side by
/// side, each with its own ports and databases. <c>mise prep-host</c> gives each clone a
/// slot that no other clone on the workstation has, in the clone's <c>clone.local.json</c>.
/// </summary>
/// <remarks>
/// Slot 0 has the ports that the hosts' launch settings and this AppHost name, and the
/// volume that it names. Each slot after it adds <see cref="PortStride"/> to each of those
/// ports, and has a volume of its own. <c>tools/commands/src/clone-slot.ts</c> does the same
/// arithmetic, for <c>mise drop-db</c> and the end-to-end tests, so change both together.
/// The AppHost's tests compile this file too, to test it.
/// </remarks>
internal sealed record CloneSlot
{
    /// <summary>The file, at the clone's root, that holds its slot.</summary>
    public const string FileName = "clone.local.json";

    /// <summary>How many clones can run side by side on one workstation.</summary>
    public const int Count = 10;

    /// <summary>
    /// How far apart two slots' ports are. The fixed ports are at least 100 apart, such as
    /// the API's 7100 and the web client's 7200, so ten slots never overlap.
    /// </summary>
    public const int PortStride = 10;

    /// <summary>The slot of a clone without a file, as in CI, which runs one clone.</summary>
    public static readonly CloneSlot First = new(0);

    public CloneSlot(int number)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(number);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(number, Count);
        Number = number;
    }

    public int Number { get; }

    /// <summary>How far each of slot 0's ports moves in this slot.</summary>
    public int PortOffset => Number * PortStride;

    /// <summary>The Podman volume that holds PostgreSQL's data for this slot's clone.</summary>
    public string PostgresVolume =>
        Number == 0 ? "b2c-starter-postgres-data" : $"b2c-starter-{Number}-postgres-data";

    /// <summary>Where one of slot 0's ports, such as Mailpit's 8025, is in this slot.</summary>
    public int Port(int slotZeroPort) => slotZeroPort + PortOffset;

    /// <summary>
    /// The slot of the clone at <paramref name="repositoryRoot"/>, or <see cref="First"/>
    /// if it has no file. <c>mise start</c> checks for the file first, so it's missing only
    /// where no one ran <c>mise prep-host</c>, as in CI.
    /// </summary>
    /// <exception cref="InvalidOperationException">If the file holds no slot.</exception>
    public static CloneSlot ReadFrom(string repositoryRoot)
    {
        var path = Path.Combine(repositoryRoot, FileName);
        if (!File.Exists(path))
        {
            return First;
        }

        try
        {
            using var file = JsonDocument.Parse(File.ReadAllText(path));
            if (
                file.RootElement.ValueKind == JsonValueKind.Object
                && file.RootElement.TryGetProperty("slot", out var slot)
                && slot.ValueKind == JsonValueKind.Number
                && slot.TryGetInt32(out var number)
                && number is >= 0 and < Count
            )
            {
                return new CloneSlot(number);
            }
        }
        catch (JsonException)
        {
            // Reported below, as is any other file that holds no slot.
        }

        throw new InvalidOperationException(
            $"{path} holds no slot from 0 to {Count - 1}. Give this clone one with: mise prep-host"
        );
    }
}

using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core;
using ParawNews.Core.Common;
using ParawNews.Core.Security;
using ParawNews.Core.Services;
using ParawNews.Data;
using ParawNews.Maintenance;

// Work on the server that no website offers. Settings have the same names as for the Admin API (backend/README.md).
const string Help = """
    new-key                             Prints a new random key for Encryption:Keys or Backup:Key.
    first-admin                         Invites the first administrator. Refused once an administrator is active.
    renew-encryption                    Encrypts everything again with Encryption:CurrentKey. Needs the account for migrations.
    backup <folder> [days to keep]      Saves, checks and encrypts the database, then deletes backups older than that (30).
    decrypt-backup <file> <new file>    Turns an encrypted backup into one that SQL Server can restore.
    """;

Console.OutputEncoding = Console.InputEncoding = Encoding.UTF8;
var environment = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") ?? "Production";
var builder = new ConfigurationBuilder().SetBasePath(AppContext.BaseDirectory).AddJsonFile("appsettings.json", optional: true);
if (environment == "Development") builder.AddUserSecrets("parawnews-admin-api");
var configuration = builder.AddEnvironmentVariables().Build();

try
{
    switch (args)
    {
        case ["new-key"]:
            Console.WriteLine(SecretBox.NewKey());
            return 0;
        case ["first-admin"]:
            await using (var services = Services())
            await using (var scope = services.CreateAsyncScope())
            {
                await DatabaseStart.PrepareAsync(scope.ServiceProvider);
                await scope.ServiceProvider.GetRequiredService<ParawNews.Data.Seed.DatabaseSeeder>().SeedAsync();
                // Asked for instead of passed on, so that the address does not stay in the history of the command line.
                var name = new LocalizedText(Ask("Name in Persian"), Ask("Name in English"));
                await scope.ServiceProvider.GetRequiredService<AccountSetup>().InviteFirstAdministratorAsync(name, Ask("Email address at Microsoft"));
            }
            Console.WriteLine("Invited. The account becomes active at the first sign-in.");
            return 0;
        case ["renew-encryption"]:
            await using (var services = Services())
            await using (var scope = services.CreateAsyncScope())
                Console.WriteLine($"Encrypted again: {await scope.ServiceProvider.GetRequiredService<EncryptionRenewal>().RunAsync()} values. The old key can be removed when this says 0.");
            return 0;
        case ["backup", var folder]:
            Console.WriteLine(await Backups().CreateAsync(folder, 30));
            return 0;
        case ["backup", var folder, var days] when int.TryParse(days, out var keep) && keep > 0:
            Console.WriteLine(await Backups().CreateAsync(folder, keep));
            return 0;
        case ["decrypt-backup", var file, var target]:
            await Backups().DecryptAsync(file, target);
            Console.WriteLine($"{target} holds readable data. Delete it as soon as it is restored.");
            return 0;
        default:
            Console.Error.WriteLine(Help);
            return 1;
    }
}
catch (DomainException refused)
{
    Console.Error.WriteLine($"Refused: {refused.Violation.Code} {string.Join(", ", refused.Violation.Errors?.Select(e => $"{e.Key}: {e.Value}") ?? [])}");
    return 2;
}

ServiceProvider Services() => new ServiceCollection()
    .AddSingleton(EncryptionSettings.Read(configuration, environment))
    .AddParawNewsDatabase(DatabaseTarget.Of(configuration, Environment.CurrentDirectory, environment)).AddParawNewsRepositories().AddParawNewsEditorialServices()
    .AddScoped<EncryptionRenewal>()
    .BuildServiceProvider();

DatabaseBackup Backups() => new(configuration.GetConnectionString(DatabaseTarget.ConnectionName) ?? "", configuration["Backup:Key"] ?? "", TimeProvider.System);

static string Ask(string question)
{
    Console.Write($"{question}: ");
    return Console.ReadLine() ?? "";
}

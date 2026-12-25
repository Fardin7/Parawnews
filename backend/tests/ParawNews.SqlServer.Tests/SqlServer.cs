using System.Runtime.CompilerServices;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Tests;
using ParawNews.Data;

namespace ParawNews
{
    /// <summary>Hides xunit's attribute for the tests in this project: without a server they are skipped, not green.</summary>
    [AttributeUsage(AttributeTargets.Method)]
    internal sealed class FactAttribute : Xunit.FactAttribute
    {
        public FactAttribute() => Skip = SqlServer.Tests.Server.WhyNot;
    }

    [AttributeUsage(AttributeTargets.Method)]
    internal sealed class TheoryAttribute : Xunit.TheoryAttribute
    {
        public TheoryAttribute() => Skip = SqlServer.Tests.Server.WhyNot;
    }
}

namespace ParawNews.SqlServer.Tests
{
    /// <summary>
    /// The SQL Server of PARAWNEWS_TEST_SQLSERVER, a connection string of an account that may create databases and logins.
    /// Use a server for tests: they create databases "pntest_..." and drop them again.
    /// </summary>
    public static class Server
    {
        public const string Variable = "PARAWNEWS_TEST_SQLSERVER";
        private static readonly string? Address = Environment.GetEnvironmentVariable(Variable) is { Length: > 0 } a ? a : null;
        public static readonly string? WhyNot = Address is null ? $"Needs a SQL Server: set {Variable} (backend/README.md)." : null;

        [ModuleInitializer]
        internal static void UseForTheRules()
        {
            if (Address is null) return;
            Newsroom.NewDatabase = () =>
            {
                if (!Empty.TryTake(out var database)) database = new TestDatabase();
                return (DatabaseTarget.SqlServer(database.Address), () => { database.Clear(); Empty.Add(database); });
            };
            AppDomain.CurrentDomain.ProcessExit += (_, _) => { while (Empty.TryTake(out var database)) database.Dispose(); };
        }

        /// <summary>Creating a database takes over a second, emptying one a few milliseconds. So the tests of the rules take turns.</summary>
        private static readonly System.Collections.Concurrent.ConcurrentBag<TestDatabase> Empty = [];

        public static string To(string database, string? login = null, string? password = null)
        {
            var b = new SqlConnectionStringBuilder(Address) { InitialCatalog = database };
            if (login is not null) (b.IntegratedSecurity, b.UserID, b.Password) = (false, login, password);
            return b.ConnectionString;
        }

        public static void Run(string address, string script)
        {
            using var connection = new SqlConnection(address);
            connection.Open();
            foreach (var part in System.Text.RegularExpressions.Regex.Split(script, @"^\s*GO\s*$", System.Text.RegularExpressions.RegexOptions.Multiline).Where(p => p.Trim().Length > 0))
            {
                using var command = new SqlCommand(part, connection) { CommandTimeout = 120 };
                command.ExecuteNonQuery();
            }
        }

        public static List<string> Read(string address, string sql)
        {
            using var connection = new SqlConnection(address);
            connection.Open();
            using var command = new SqlCommand(sql, connection);
            using var reader = command.ExecuteReader();
            var rows = new List<string>();
            while (reader.Read()) rows.Add(string.Join("|", Enumerable.Range(0, reader.FieldCount).Select(i => reader.GetValue(i))));
            return rows;
        }

        public static string Script(string name) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "database", name));
    }

    /// <summary>A database of its own, built with the same script an operator runs.</summary>
    public sealed class TestDatabase : IDisposable
    {
        private readonly List<string> _logins = [];
        public string Name { get; } = $"pntest_{Guid.NewGuid():N}";
        public string Address => Server.To(Name);

        public TestDatabase(bool withTables = true)
        {
            Server.Run(Server.To("master"), $"CREATE DATABASE [{Name}]; ALTER DATABASE [{Name}] SET READ_COMMITTED_SNAPSHOT ON");
            if (withTables) Server.Run(Address, Server.Script("01-tables.sql"));
        }

        public ParawNewsDbContext Open() => new(new DbContextOptionsBuilder<ParawNewsDbContext>().UseSqlServer(Address).Options);

        public void Clear() => Server.Run(Address, string.Join(";", new[]
        {
            "AuditLog", "FeatureFlags", "ArticleVersions", "Articles", "Media", "UserPermissionGrants", "Users", "RolePermission", "Roles", "Permissions", "ContentTypes", "Places", "Sections",
        }.Select(t => $"DELETE FROM [{t}]")));

        /// <summary>A login with only the rights of this role.</summary>
        public string LoginWith(string role)
        {
            var (login, password) = ($"{Name}_{_logins.Count}", $"Aa1!{Guid.NewGuid():N}");
            Server.Run(Address, $"CREATE LOGIN [{login}] WITH PASSWORD = '{password}'; CREATE USER [{login}] FOR LOGIN [{login}]; ALTER ROLE {role} ADD MEMBER [{login}]");
            _logins.Add(login);
            return Server.To(Name, login, password);
        }

        public void Dispose()
        {
            Server.Run(Server.To("master"), $"ALTER DATABASE [{Name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{Name}]");
            foreach (var login in _logins) Server.Run(Server.To("master"), $"DROP LOGIN [{login}]");
        }
    }
}

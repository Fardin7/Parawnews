using Microsoft.Extensions.Logging;
using ParawNews.Data;

namespace ParawNews.Data.Tests;

public class DatabaseTargetTests
{
    [Fact]
    public void The_start_warns_when_stories_are_only_in_memory_and_never_shows_the_connection_string()
    {
        var log = new Lines();
        log.AnnounceDatabase(DatabaseTarget.InMemory);
        Assert.Equal(LogLevel.Warning, log.Single().Level);
        Assert.Contains("LOST", log.Single().Text);

        log.Clear();
        log.AnnounceDatabase(DatabaseTarget.SqlServer("Server=db.example;Password=secret"));
        Assert.Equal((LogLevel.Information, "Stories are stored in SQL Server."), log.Single());
    }

    private sealed class Lines : List<(LogLevel Level, string Text)>, ILogger
    {
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error, Func<TState, Exception?, string> text) => Add((level, text(state, error)));
        public bool IsEnabled(LogLevel level) => true;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    }
}

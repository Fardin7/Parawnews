using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace ParawNews.LogTesting;

/// <summary>Everything a host writes to its log, with exceptions as a log file would show them.</summary>
public sealed class LogCatcher : ILoggerProvider, ILogger
{
    private readonly ConcurrentQueue<string> _lines = [];
    public string Text => string.Join("\n", _lines);

    public ILogger CreateLogger(string category) => this;
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(LogLevel level) => true;
    public void Log<TState>(LogLevel level, EventId id, TState state, Exception? exception, Func<TState, Exception?, string> format) => _lines.Enqueue($"{level}: {format(state, exception)} {exception}");
    public void Dispose() { }
}

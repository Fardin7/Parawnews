using System.Runtime.CompilerServices;

namespace ParawNews.Tests;

/// <summary>
/// Compiled into every test project. The APIs read a developer's user secrets in Development, and those name a real database, which a
/// test would write into. An environment variable wins over user secrets, and an empty one means "not set"; a test's own settings win over both.
/// </summary>
internal static class NoLocalDatabase
{
#pragma warning disable CA2255 // meant for applications, but this must run before the first host of a test project
    [ModuleInitializer]
    internal static void Forget() => Environment.SetEnvironmentVariable("ConnectionStrings__ParawNews", "");
#pragma warning restore CA2255
}

using System.Net;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using ParawNews.Admin.Api.Contract;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Common;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Development;

/// <summary>
/// Signs in a sample account without checking a password. Four locks: this folder is not compiled into a release build,
/// the setting must be "Development", the environment must be Development, and the API must listen on this computer only.
/// </summary>
internal static class DevelopmentSignIn
{
    public static void Add(IServiceCollection services, IHostEnvironment environment)
    {
        if (!environment.IsDevelopment()) throw new InvalidOperationException("The development sign-in only starts in the Development environment.");
        services.AddHostedService<LocalOnly>();
    }

    public static async Task<IResult> SignInAsync(LoginRequest body, HttpContext http, SessionService sessions, AccountService accounts, CancellationToken ct)
    {
        if (http.Connection.RemoteIpAddress is { } caller && !IPAddress.IsLoopback(caller)) throw new DomainException(Violation.NotConnected());
        var user = await sessions.SignInAsync(new(body.Username, Subject: null, HasTwoFactor: true), ct);
        var principal = Session.PrincipalFor(user, hasTwoFactor: true, http.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow());
        await http.SignInAsync(Session.Scheme, principal);
        http.User = principal; // the anti-CSRF token belongs to this person
        var me = await http.RequestServices.GetRequiredService<AccessService>().FindActorAsync(user.Id, ct: ct);
        return Results.Json(new SessionDto(http.IssueCsrfToken(), http.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow() + Session.Lifetime, (await accounts.GetMeAsync(me!, ct)).ToDto()), statusCode: 201);
    }

    /// <summary>Checked once the real addresses are known, whichever setting they came from. An exception here stops the host.</summary>
    private sealed class LocalOnly(IServer server) : IHostedLifecycleService
    {
        public Task StartedAsync(CancellationToken ct)
        {
            var open = server.Features.Get<IServerAddressesFeature>()?.Addresses.FirstOrDefault(a => !IsLocal(BindingAddress.Parse(a).Host));
            return open is null ? Task.CompletedTask : throw new InvalidOperationException($"The development sign-in must not listen on {open}. Use http://localhost:5080.");
        }

        private static bool IsLocal(string host) => host == "localhost" || IPAddress.TryParse(host, out var address) && IPAddress.IsLoopback(address);

        public Task StartingAsync(CancellationToken ct) => Task.CompletedTask;
        public Task StartAsync(CancellationToken ct) => Task.CompletedTask;
        public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
        public Task StoppingAsync(CancellationToken ct) => Task.CompletedTask;
        public Task StoppedAsync(CancellationToken ct) => Task.CompletedTask;
    }
}

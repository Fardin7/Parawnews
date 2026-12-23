using Microsoft.AspNetCore.Authorization;
using ParawNews.Core;
using ParawNews.Data;
using ParawNews.Data.Seed;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.AddServerHeader = false);

builder.Services.AddParawNewsDatabase().AddParawNewsRepositories().AddParawNewsEditorialServices();
builder.Services.AddHealthChecks();

// Deny by default: an endpoint without its own rule needs a signed-in person. Sign-in itself comes in Phase 2; until
// then DenyAll has no scheme that could let anyone in.
builder.Services.AddAuthentication(DenyAllHandler.Scheme).AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, DenyAllHandler>(DenyAllHandler.Scheme, null);
builder.Services.AddAuthorizationBuilder().SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

var app = builder.Build();
using (var scope = app.Services.CreateScope())
    await scope.ServiceProvider.GetRequiredService<DatabaseSeeder>().SeedAsync();

app.UseAuthentication();
app.UseAuthorization();
app.MapHealthChecks("/health").AllowAnonymous();
app.Run();

public partial class Program;

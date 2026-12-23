using ParawNews.Admin.Api.Endpoints;
using ParawNews.Admin.Api.Http;
using ParawNews.Admin.Api.Security;
using ParawNews.Core;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Services;
using ParawNews.Data;
using ParawNews.Data.Seed;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => (o.AddServerHeader, o.Limits.MaxRequestBodySize) = (false, Hardening.MaxBody));
var (services, configuration, environment) = (builder.Services, builder.Configuration, builder.Environment);
var signIn = configuration.GetSection("Authentication").Get<SignInOptions>() ?? new();

services.AddSingleton<IRichTextSanitizer, PolicySanitizer>();
// Only what really works here; see FeatureFlagService.
services.AddSingleton(new ConnectedFeatures(signIn.Provider == SignInProvider.Microsoft
    ? new HashSet<string> { "serverPermissions", "realAuth", "externalSignIn", "twoFactorAuth" }
    : new HashSet<string> { "serverPermissions" }));
services.AddParawNewsDatabase(LocalDatabase.File(configuration, environment.ContentRootPath, environment.EnvironmentName)).AddParawNewsRepositories().AddParawNewsEditorialServices();
services.AddScoped<ArticleEndpoints.Presenter>();

services.ConfigureHttpJsonOptions(o => Json.Configure(o.SerializerOptions));
services.AddExceptionHandler<Problems.Handler>();
services.AddHealthChecks();
services.AddProxySupport(configuration).AddPanelCors(configuration).AddLimits(configuration).AddAccessRules();

var authentication = services.AddSession(environment);
if (signIn.Provider == SignInProvider.Microsoft) authentication.AddExternalSignIn(signIn);
if (signIn.Provider == SignInProvider.Development)
#if DEBUG
    ParawNews.Admin.Api.Development.DevelopmentSignIn.Add(services, environment);
#else
    throw new InvalidOperationException("The development sign-in does not exist in a release build.");
#endif

var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    await LocalDatabase.CreateAsync(scope.ServiceProvider);
    await scope.ServiceProvider.GetRequiredService<DatabaseSeeder>().SeedAsync();
#if DEBUG
    if (signIn.Provider == SignInProvider.Development) await ParawNews.Admin.Api.Development.SampleData.LoadAsync(scope.ServiceProvider);
#endif
}

app.UseForwardedHeaders();
app.UseSecurityHeaders();
app.UseExceptionHandler(_ => { });
app.UseStatusCodePages(context => Problems.WriteStatusAsync(context.HttpContext));
if (!environment.IsDevelopment()) app.UseHsts().UseHttpsRedirection();
app.UseRouting();
app.UseCors();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();
app.UseCsrfProtection();

app.MapHealthChecks("/health").AllowAnonymous();
var api = app.MapGroup("/api/v1");
api.MapAuth(signIn);
api.MapUsers();
api.MapStructure();
api.MapArticles();
api.MapMedia();
api.MapAudit();
api.MapFlags();
app.Run();

public partial class Program;

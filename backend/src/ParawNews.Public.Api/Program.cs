using ParawNews.Data;
using ParawNews.Public.Api;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => (o.AddServerHeader, o.Limits.MaxRequestBodySize) = (false, 0));
var (services, configuration, environment) = (builder.Services, builder.Configuration, builder.Environment);

// Read-only host: one reader of published content. The repositories that can write and the editorial services are
// deliberately NOT registered here, and there is no sign-in: nothing in this process knows an account.
services.AddParawNewsPublishedContent(LocalDatabase.File(configuration, environment.ContentRootPath, environment.EnvironmentName));
services.ConfigureHttpJsonOptions(o => Json.Configure(o.SerializerOptions));
services.AddExceptionHandler<Problems.Handler>();
services.AddHealthChecks();
services.AddProxySupport(configuration).AddRequestLimit(configuration).AddAnswerCache(configuration);

var app = builder.Build();
app.UseForwardedHeaders();
app.UseSecurityHeaders();
app.UseExceptionHandler(_ => { });
app.UseStatusCodePages(context => Problems.WriteAsync(context.HttpContext, context.HttpContext.Response.StatusCode));
if (!environment.IsDevelopment()) app.UseHsts().UseHttpsRedirection();
app.UseRouting();
app.UseRateLimiter();
app.UseOutputCache();

app.MapHealthChecks("/health");
app.MapGroup("/api/v1/public").MapPublishedContent();
app.Run();

public partial class Program;

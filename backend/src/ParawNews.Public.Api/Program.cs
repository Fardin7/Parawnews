using ParawNews.Data;
using ParawNews.Data.Seed;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.AddServerHeader = false);

// Read-only host: the repositories that can write and the editorial services are deliberately NOT registered here.
// Phase 3 adds one reader that returns published, approved content only.
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddParawNewsDatabase();
builder.Services.AddHealthChecks();

var app = builder.Build();
using (var scope = app.Services.CreateScope())
    await scope.ServiceProvider.GetRequiredService<DatabaseSeeder>().SeedAsync();

app.MapHealthChecks("/health");
app.Run();

public partial class Program;

using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

public class StructureTests
{
    private static readonly LocalizedText Name = new("نام", "Name", "Name");

    private static async Task<(Newsroom Room, Func<CreateSection, Task<Section>> Create, Func<string, UpdateSection, Task<Section>> Update)> Sections()
    {
        var room = await Newsroom.OpenAsync();
        var chief = await room.As(Newsroom.Chief);
        return (room, x => room.Ask<SectionService, Section>(s => s.CreateAsync(chief, x)), (id, x) => room.Ask<SectionService, Section>(s => s.UpdateAsync(chief, id, x)));
    }

    [Fact]
    public async Task Only_chief_editor_and_administrator_change_the_structure()
    {
        using var room = await Newsroom.OpenAsync();
        foreach (var who in new[] { Newsroom.Reporter, Newsroom.Editor })
        {
            var actor = await room.As(who);
            await Expect.Refused("forbidden", () => room.Do<SectionService>(s => s.CreateAsync(actor, new(Name, "x"))));
            await Expect.Refused("forbidden", () => room.Do<ContentTypeService>(s => s.UpdateAsync(actor, "news", new(Active: false))));
            await Expect.Refused("forbidden", () => room.Do<PlaceService>(s => s.ReorderAsync(actor, [])));
        }
        var admin = await room.As(Newsroom.Admin);
        await room.Do<ContentTypeService>(s => s.CreateAsync(admin, new(Name, "interview")));
        Assert.Equal("contentType.create", Assert.Single(await room.Audit()).Action);
    }

    [Fact]
    public async Task Categories_have_three_levels_at_most_also_when_a_branch_moves()
    {
        var (room, create, update) = await Sections();
        using var _ = room;
        await create(new(Name, "a", "politics"));
        await create(new(Name, "b", "a"));
        await Expect.Refused("validation", () => create(new(Name, "c", "b")), "parentId", "tax.val.depth");
        await Expect.Refused("validation", () => update("a", new() { ParentId = "b" }), "parentId", "tax.val.parentCycle");
        await Expect.Refused("validation", () => update("a", new() { ParentId = "a" }), "parentId", "tax.val.parentCycle");
        await create(new(Name, "d", "economy"));
        await Expect.Refused("validation", () => update("a", new() { ParentId = "d" }), "parentId", "tax.val.depth");
        await Expect.Refused("validation", () => update("a", new() { ParentId = "ghost" }), "parentId", "tax.val.parentMissing");
        Assert.Equal("economy", (await update("a", new() { ParentId = "economy" })).ParentId);
        Assert.Null((await update("a", new() { ParentId = new Optional<string>(null, true) })).ParentId);
    }

    [Fact]
    public async Task The_id_stays_when_the_web_address_changes()
    {
        var (room, create, update) = await Sections();
        using var _ = room;
        var changed = await update("sports", new() { Slug = "sport" });
        Assert.Equal(("sports", "sport"), (changed.Id, changed.Slug));
        await Expect.Refused("validation", () => create(new(Name, "sport")), "slug", "tax.val.slugTaken");
        await Expect.Refused("validation", () => create(new(Name, "sports")), "slug", "tax.val.slugTaken"); // still somebody's permanent id
        await Expect.Refused("validation", () => create(new(Name, "Not a slug")), "slug", "tax.val.slug");
        await Expect.Refused("validation", () => create(new(new("نام", "", "Name"), "ok")), "name.en", "tax.val.name");
    }

    [Fact]
    public async Task A_switched_off_category_hides_its_branch_but_stories_keep_it()
    {
        var (room, create, update) = await Sections();
        using var _ = room;
        await create(new(Name, "a", "politics"));
        var id = await room.Draft(Newsroom.Reporter);
        await room.Update(Newsroom.Reporter, id, new() { SectionIds = ["a"] });
        await update("politics", new() { Active = false });
        await Expect.Refused("validation", () => room.Update(Newsroom.Reporter, id, new() { SectionIds = ["politics"] }), "sectionIds", "val.sections");
        Assert.Equal(["a", "tech"], (await room.Update(Newsroom.Reporter, id, new() { SectionIds = ["a", "tech"] })).SectionIds);
    }

    [Fact]
    public async Task Something_always_stays_active()
    {
        var (room, _, update) = await Sections();
        using var __ = room;
        foreach (var id in new[] { "economy", "culture", "sports", "tech", "local" }) await update(id, new() { Active = false });
        await Expect.Refused("last_active", () => update("politics", new() { Active = false }));
        await Expect.Refused("last_active", () => update("politics", new() { ParentId = "economy" }));
        var chief = await room.As(Newsroom.Chief);
        foreach (var id in new[] { "article", "report" }) await room.Do<ContentTypeService>(s => s.UpdateAsync(chief, id, new(Active: false)));
        await Expect.Refused("last_active", () => room.Do<ContentTypeService>(s => s.UpdateAsync(chief, "news", new(Active: false))));
    }

    [Fact]
    public async Task A_new_order_names_every_sibling_once()
    {
        using var room = await Newsroom.OpenAsync();
        var chief = await room.As(Newsroom.Chief);
        Task<IReadOnlyList<ContentType>> Order(params string[] ids) => room.Ask<ContentTypeService, IReadOnlyList<ContentType>>(s => s.ReorderAsync(chief, ids));
        foreach (var bad in new[] { new[] { "news", "article" }, ["news", "news", "article"], ["news", "article", "ghost"] })
            await Expect.Refused("validation", () => Order(bad), "orderedIds", "tax.val.order");
        Assert.Equal(["report", "news", "article"], (await Order("report", "news", "article")).Select(t => t.Id));
        Assert.Equal(["report", "news", "article"], (await room.Ask<ContentTypeService, IReadOnlyList<ContentType>>(s => s.ListAsync(chief))).Select(t => t.Id));
    }

    [Theory]
    [InlineData("90", "180", null)]
    [InlineData("-90", "-180", null)]
    [InlineData("90.000001", "0", "lat")]
    [InlineData("0", "-180.000001", "lon")]
    [InlineData("north", "0", "lat")]
    public async Task Coordinates_must_be_on_the_globe(string lat, string lon, string? field)
    {
        using var room = await Newsroom.OpenAsync();
        var chief = await room.As(Newsroom.Chief);
        Task Create() => room.Do<PlaceService>(s => s.CreateAsync(chief, new(Name, "x", PlaceRules.ParseCoordinate(lat), PlaceRules.ParseCoordinate(lon))));
        if (field is null) await Create();
        else await Expect.Refused("validation", Create, field, $"place.val.{field}");
    }

    [Fact]
    public async Task Locations_keep_six_decimals_and_can_be_renamed()
    {
        using var room = await Newsroom.OpenAsync();
        var chief = await room.As(Newsroom.Chief);
        var place = await room.Ask<PlaceService, Place>(s => s.CreateAsync(chief, new(Name, "paveh", 35.04331249m, 46.3565m, new("کرمانشاه"))));
        Assert.Equal(35.043312m, place.Latitude);
        place = await room.Ask<PlaceService, Place>(s => s.UpdateAsync(chief, "paveh", new(Name: new(En: "Paveh")), 1));
        Assert.Equal(("نام", "Paveh", 2), (place.Name.Fa, place.Name.En, place.Revision));
        await Expect.Refused("stale_revision", () => room.Do<PlaceService>(s => s.UpdateAsync(chief, "paveh", new(Active: false), 1)));
    }

    [Fact]
    public async Task Seed_data_is_complete_and_seeding_again_changes_nothing()
    {
        using var room = await Newsroom.OpenAsync();
        var chief = await room.As(Newsroom.Chief);
        await room.Do<PlaceService>(s => s.UpdateAsync(chief, "berlin", new(Active: false)));
        await room.Do<Data.Seed.DatabaseSeeder>(s => s.SeedAsync());
        Assert.Equal(["politics", "economy", "culture", "sports", "tech", "local"], (await room.Ask<ITermRepository<Section>, IReadOnlyList<Section>>(r => r.ListAsync())).OrderBy(s => s.Order).Select(s => s.Id));
        Assert.Equal(["news", "article", "report"], (await room.Ask<ITermRepository<ContentType>, IReadOnlyList<ContentType>>(r => r.ListAsync())).OrderBy(s => s.Order).Select(s => s.Id));
        var places = (await room.Ask<ITermRepository<Place>, IReadOnlyList<Place>>(r => r.ListAsync())).OrderBy(s => s.Order).ToList();
        Assert.Equal(["berlin", "cologne", "munich", "kermanshah", "tehran", "shiraz"], places.Select(p => p.Id));
        Assert.False(places[0].IsActive);
        Assert.All(places, p => { Assert.NotNull(PlaceRules.MapPosition(p.Latitude, p.Longitude)); Assert.All(Languages.All, l => Assert.NotEmpty(p.Name[l])); });
        Assert.Equal(4, (await room.Ask<IRoleRepository, IReadOnlyList<Role>>(r => r.ListAsync())).Count);
    }
}

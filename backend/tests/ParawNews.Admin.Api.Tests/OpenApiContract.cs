using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using YamlDotNet.Core;
using YamlDotNet.RepresentationModel;

namespace ParawNews.ContractTesting;

internal sealed record Operation(string Id, string Method, string Path, bool IsAnonymous, string[] Permissions, JsonObject Definition);

/// <summary>contracts/openapi.yaml, read once. Checks JSON against its schemas; a field the contract does not name is an error.</summary>
internal static class OpenApiContract
{
    private static readonly JsonObject Document = Load();

    /// <summary>What the Admin API must implement.</summary>
    public static readonly IReadOnlyList<Operation> Operations = Read(isPublic: false);
    /// <summary>What the Public API must implement: the "publishing" operations.</summary>
    public static readonly IReadOnlyList<Operation> PublicOperations = Read(isPublic: true);

    private static List<Operation> Read(bool isPublic) =>
    [
        .. from path in Document["paths"]!.AsObject()
           from method in path.Value!.AsObject()
           where method.Key != "parameters"
           let o = method.Value!.AsObject()
           where o["tags"]!.AsArray().Any(t => (string?)t == "publishing") == isPublic
           select new Operation((string)o["operationId"]!, method.Key.ToUpperInvariant(), path.Key, o["security"] is JsonArray { Count: 0 },
               ((string?)o["x-permission"] ?? "").Split('|', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries), o),
    ];

    public static Operation? Find(string method, string path) =>
        Operations.Concat(PublicOperations).Where(o => o.Method == method && Regex.IsMatch(path, "^" + Regex.Replace(o.Path, @"\{\w+\}", "[^/]+") + "$")).MinBy(o => o.Path.Count(c => c == '{'));

    public static IEnumerable<string> CheckRequest(Operation operation, JsonNode? body) =>
        operation.Definition["requestBody"]?["content"]?["application/json"]?["schema"] is { } schema ? Check(schema, body, "request") : [];

    public static IEnumerable<string> CheckResponse(Operation operation, int status, JsonNode? body)
    {
        if (Resolve(operation.Definition["responses"]?[status.ToString(CultureInfo.InvariantCulture)]) is not { } response) return [$"status {status} is not in the contract"];
        var schema = response["content"]?.AsObject().First().Value?["schema"];
        return schema is null ? body is null ? [] : ["the contract has no body here"] : Check(schema, body, "answer");
    }

    private static List<string> Check(JsonNode schema, JsonNode? value, string at)
    {
        var errors = new List<string>();
        Check(schema, value, at, errors, []);
        return errors;
    }

    /// <param name="known">Fields named by any part of an allOf.</param>
    private static void Check(JsonNode node, JsonNode? value, string at, List<string> errors, HashSet<string> known, bool isPart = false)
    {
        var schema = Resolve(node)!.AsObject();
        if (schema["oneOf"] is JsonArray options)
        {
            if (!options.Any(o => Check(o!, value, at).Count == 0)) errors.Add($"{at}: fits none of the options ({string.Join("; ", Check(options[0]!, value, at))})");
            return;
        }
        if (schema["allOf"] is JsonArray parts)
            foreach (var part in parts) Check(part!, value, at, errors, known, isPart: true);

        var types = schema["type"] switch { JsonArray several => [.. several.Select(t => (string)t!)], null => [], var one => new[] { (string)one! } };
        if (types.Length > 0 && !types.Contains(TypeOf(value)) && !(types.Contains("number") && TypeOf(value) == "integer"))
        {
            errors.Add($"{at}: is {TypeOf(value)}, should be {string.Join(" or ", types)}");
            return;
        }
        if (schema["enum"] is JsonArray allowed && !allowed.Any(a => JsonNode.DeepEquals(a, value))) errors.Add($"{at}: {value?.ToJsonString()} is not in the list");
        if (value is JsonArray items)
        {
            if (items.Count < ((int?)schema["minItems"] ?? 0) || items.Count > ((int?)schema["maxItems"] ?? int.MaxValue)) errors.Add($"{at}: has {items.Count} items");
            if (schema["items"] is { } item) for (var i = 0; i < items.Count; i++) Check(item, items[i], $"{at}[{i}]", errors, []);
        }
        if (value is JsonValue && TypeOf(value) == "string")
        {
            var text = (string)value!;
            if (schema["pattern"] is { } pattern && !Regex.IsMatch(text, (string)pattern!)) errors.Add($"{at}: \"{text}\" does not match {pattern}");
            if ((string?)schema["format"] == "date-time" && !DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, out _)) errors.Add($"{at}: \"{text}\" is not a time");
        }
        if (value is not JsonObject record) return;

        foreach (var name in schema["required"]?.AsArray() ?? [])
            if (!record.ContainsKey((string)name!)) errors.Add($"{at}.{name}: is missing");
        foreach (var (name, property) in schema["properties"]?.AsObject() ?? [])
        {
            known.Add(name);
            if (record.TryGetPropertyValue(name, out var field)) Check(property!, field, $"{at}.{name}", errors, []);
        }
        if (isPart || schema["additionalProperties"] is JsonValue) return;
        if (schema["additionalProperties"] is JsonObject any) foreach (var (name, field) in record.Where(f => !known.Contains(f.Key))) Check(any, field, $"{at}.{name}", errors, []);
        else if (known.Count > 0) errors.AddRange(record.Where(f => !known.Contains(f.Key)).Select(f => $"{at}.{f.Key}: is not in the contract"));
    }

    private static string TypeOf(JsonNode? value) => value switch
    {
        null => "null",
        JsonObject => "object",
        JsonArray => "array",
        _ => value.GetValueKind() switch
        {
            JsonValueKind.String => "string",
            JsonValueKind.Number => value.ToJsonString().All(c => char.IsDigit(c) || c == '-') ? "integer" : "number",
            _ => "boolean",
        },
    };

    private static JsonNode? Resolve(JsonNode? node)
    {
        while ((string?)(node as JsonObject)?["$ref"] is { } reference) node = reference[2..].Split('/').Aggregate((JsonNode)Document, (n, key) => n[key]!);
        return node;
    }

    private static JsonObject Load()
    {
        var yaml = new YamlStream();
        using var file = File.OpenText(Path.Combine(AppContext.BaseDirectory, "openapi.yaml"));
        yaml.Load(file);
        return ToJson(yaml.Documents[0].RootNode)!.AsObject();
    }

    private static JsonNode? ToJson(YamlNode node) => node switch
    {
        YamlMappingNode map => new JsonObject(map.Children.Select(c => KeyValuePair.Create(((YamlScalarNode)c.Key).Value!, ToJson(c.Value)))),
        YamlSequenceNode list => new JsonArray([.. list.Select(ToJson)]),
        YamlScalarNode { Style: not ScalarStyle.Plain } text => text.Value,
        YamlScalarNode { Value: "null" or "" } => null,
        YamlScalarNode { Value: "true" or "false" } flag => flag.Value == "true",
        YamlScalarNode number when double.TryParse(number.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out _) => JsonNode.Parse(number.Value!),
        YamlScalarNode text => text.Value,
        _ => throw new NotSupportedException(),
    };
}

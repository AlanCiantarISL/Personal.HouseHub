namespace HouseHub.Api.Features.InventoryBarcodes;

public static class HouseHubInventoryCategorySuggester
{
    public static string Suggest(string? categories, string? productType = null)
    {
        var value = $"{productType} {categories}".ToLowerInvariant();

        if (containsAny(value, "beauty", "cosmetic", "personal care", "toiletr", "shampoo", "soap", "deodorant"))
        {
            return "Toiletries";
        }

        if (containsAny(value, "petfood", "pet food", "pet supplies", "dog food", "cat food"))
        {
            return "Pet";
        }

        if (containsAny(value, "household", "cleaning", "detergent", "laundry", "dishwash", "paper product"))
        {
            return "Household";
        }

        if (containsAny(value, "frozen", "ice cream", "sorbet"))
        {
            return "Freezer";
        }

        if (containsAny(
            value,
            "dairy",
            "milk",
            "cheese",
            "yogurt",
            "yoghurt",
            "cream",
            "butter",
            "egg",
            "chilled",
            "refrigerated"))
        {
            return "Fridge";
        }

        if (containsAny(value, "fruit", "vegetable", "produce", "salad", "legume"))
        {
            return "Fruit & Veg";
        }

        if (containsAny(value, "bread", "bakery", "pastry", "pastries", "cake"))
        {
            return "Bakery";
        }

        if (containsAny(
            value,
            "snack",
            "confection",
            "chocolate",
            "candy",
            "sweet",
            "biscuit",
            "cookie",
            "crisp",
            "chip"))
        {
            return "Snacks";
        }

        if (containsAny(
            value,
            "beverage",
            "drink",
            "juice",
            "water",
            "coffee",
            "tea",
            "soft drink",
            "soda"))
        {
            return "Drinks";
        }

        return productType?.Equals("product", StringComparison.OrdinalIgnoreCase) == true
            ? "Household"
            : "Pantry";
    }

    private static bool containsAny(string value, params string[] terms) =>
        terms.Any(term => value.Contains(term, StringComparison.Ordinal));
}

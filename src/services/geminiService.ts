import { Type } from "@google/genai";
import { Recipe } from "../types";

// Schema matches the original Gemini structured output schema
const recipeSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    ingredients: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          amount: { type: Type.STRING },
          protein: { type: Type.NUMBER },
        },
        required: ["name", "amount", "protein"],
      },
    },
    instructions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    proteinPerServing: { type: Type.NUMBER },
    calories: { type: Type.NUMBER },
    prepTime: { type: Type.NUMBER },
  },
  required: [
    "title",
    "description",
    "ingredients",
    "instructions",
    "proteinPerServing",
    "calories",
    "prepTime",
  ],
};

export async function generateRecipe(
  mealType: string,
  proteinGoal: number,
  dietaryPreference: string,
  region: string,
  baseIngredient?: string
): Promise<Recipe> {
  const prompt = `Generate a high-protein ${mealType} recipe for a user in ${region}.
  Protein Goal for this meal: ${proteinGoal}g.
  Dietary Preference: ${dietaryPreference}.
  ${baseIngredient ? `MANDATORY Base Ingredient: ${baseIngredient}. The recipe MUST feature this as the primary protein source.` : "Suggest a suitable high-protein base ingredient common in this region."}
  Focus on local ingredients available in ${region} (US/Europe).
  Provide a unique and creative variation.
  Provide the response in JSON format.`;

  // Calls our Express proxy — GEMINI_API_KEY never reaches the browser
  const res = await fetch("/api/gemini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gemini-2.0-flash",
      prompt,
      responseSchema: recipeSchema,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error ?? `Gemini API error: ${res.status}`);
  }

  const { text } = await res.json();
  const recipeData = JSON.parse(text);

  return {
    ...recipeData,
    authorId: "AI",
    authorName: "MacroChef AI",
    isPublic: true,
    region,
    mealType: mealType as any,
    createdAt: new Date().toISOString(),
  };
}

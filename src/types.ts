export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  weight: number;
  height: number;
  age: number;
  gender: 'male' | 'female' | 'other';
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  dailyProteinGoal: number;
  mealTimings: {
    breakfast: string;
    lunch: string;
    dinner: string;
  };
  dietaryPreference: 'none' | 'vegetarian' | 'vegan' | 'keto' | 'paleo' | 'mediterranean';
  region: 'US' | 'Europe';
}

export interface Ingredient {
  name: string;
  amount: string;
  protein: number;
}

export interface Recipe {
  id?: string;
  title: string;
  description: string;
  ingredients: Ingredient[];
  instructions: string[];
  proteinPerServing: number;
  calories: number;
  prepTime: number;
  authorId: string;
  authorName: string;
  isPublic: boolean;
  region: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  createdAt: string;
}

export interface MealLog {
  id?: string;
  userId: string;
  recipeId?: string;
  recipeTitle: string;
  proteinAmount: number;
  mealType: string;
  date: string;
  timestamp: string;
}

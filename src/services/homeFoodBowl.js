const HOME_FOOD_BOWLS = {
  Vegetarian: {
    src: "/images/food-bowls/vegetarian-bowl.jpg",
    alt: "A ceramic bowl of colourful vegetables with broccoli and carrots",
  },
  "Non-vegetarian": {
    src: "/images/food-bowls/non-vegetarian-bowl.jpg",
    alt: "A bowl of cooked chicken, rice and vegetables",
  },
  Eggetarian: {
    src: "/images/food-bowls/eggetarian-bowl.jpg",
    alt: "A bowl of boiled eggs with fresh greens and vegetables",
  },
  Vegan: {
    src: "/images/food-bowls/vegan-bowl.webp",
    alt: "A plant-based bowl with chickpeas and fresh vegetables",
  },
};

export function getHomeFoodBowl(dietaryType) {
  return HOME_FOOD_BOWLS[dietaryType] || HOME_FOOD_BOWLS.Vegetarian;
}

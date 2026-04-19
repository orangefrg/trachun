import type { CategoryDefinition } from "@trachun/shared";

export const CATEGORIES: CategoryDefinition[] = [
  {
    id: "groceries",
    label: "Groceries",
    description: "Supermarkets, grocery chains, farmers markets, bulk food shops",
  },
  {
    id: "dining",
    label: "Dining",
    description: "Cafes, coffee shops, bakeries, restaurants, bars where the primary spend is eating on site",
  },
  {
    id: "food_delivery",
    label: "Ordering food",
    description: "Wolt, Glovo, Uber Eats and similar meal-delivery or takeaway platforms",
  },
  {
    id: "local_transport",
    label: "Local transport",
    description: "Taxis, ride-hailing, city buses, trams, metro, local commuter rail",
  },
  {
    id: "travel",
    label: "Travel",
    description: "Flights, intercity or long-distance trains, long-haul coaches, travel booking fees",
  },
  {
    id: "vacation",
    label: "Vacation",
    description: "Hotels, hostels, short-term rentals (e.g. Airbnb), vacation apartments",
  },
  {
    id: "digital",
    label: "Digital",
    description: "Streaming, software subscriptions, cloud services, app stores (e.g. Spotify, OpenAI, Apple)",
  },
  {
    id: "health",
    label: "Health",
    description: "Doctors, clinics, dentists, pharmacies, medical supplies, therapy",
  },
  {
    id: "car",
    label: "Car",
    description: "Fuel, car wash, repairs, spare parts, parking, tolls, vehicle insurance and registration",
  },
  {
    id: "household",
    label: "Household",
    description: "Cleaning chemicals, detergents, kitchen and home utensils, light home consumables",
  },
  {
    id: "shop_packs",
    label: "Shop packaging",
    description: "Shopper bags, plastic bags, paper bags, wrapping paper, etc.",
  },
  {
    id: "electronics",
    label: "Electronics",
    description: "Phones, laptops, accessories, cameras, appliances sold as hardware",
  },
  {
    id: "personal",
    label: "Personal",
    description: "Toiletries, cosmetics, hair salons, barbers, beauty and personal-care services",
  },
  {
    id: "hobbies",
    label: "Hobbies",
    description: "Games, hobby shops, cinemas, theatres, concerts, sports events, books and media for leisure",
  },
  {
    id: "other",
    label: "Other",
    description: "Anything that does not fit the categories above",
  },
];

export const DEFAULT_CATEGORY_ID = "other";

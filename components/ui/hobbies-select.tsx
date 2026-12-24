"use client";

import CreatableSelect from "react-select/creatable";

import { cn } from "@/lib/utils";

import { themedSelectStyles } from "./select-theme";

// Predefined hobbies relevant for hackathon participants.
// Keep each one short: the profile stores all picks in 200 characters.
export const PREDEFINED_HOBBIES = [
  // Technical
  "Programming",
  "Web Development",
  "Mobile Development",
  "AI/Machine Learning",
  "Cybersecurity",
  "CTF Competitions",
  "Blockchain",
  "Game Development",
  "Robotics",
  "Data Science",
  "IoT",
  "Hardware Hacking",
  "3D Printing",
  "AR/VR",
  "Cloud Computing",
  "DevOps",
  "Embedded Systems",
  "Quantum Computing",
  "Bioinformatics",
  "Competitive Programming",
  "Open Source",
  "Home Servers",
  "Mechanical Keyboards",
  // Creative
  "UI/UX Design",
  "Digital Art",
  "3D Modeling",
  "Animation",
  "Filmmaking",
  "Music Production",
  "Playing an Instrument",
  "Singing",
  "Creative Writing",
  "Poetry",
  "Graphic Design",
  "Cosplay",
  "Fashion",
  "Pottery",
  "Knitting",
  "Origami",
  "Cooking",
  "Baking",
  "Photography",
  "Music",
  "Writing",
  // Games and niche
  "Gaming",
  "Esports",
  "Speedrunning",
  "Tabletop RPGs",
  "Board Games",
  "Chess",
  "Puzzles",
  "Escape Rooms",
  "Magic Tricks",
  "Rubik's Cubes",
  "Lock Picking",
  "Ham Radio",
  "Retro Computing",
  "Game Collecting",
  "Anime",
  "Shonen Anime",
  "Slice of Life Anime",
  "Mecha Anime",
  "Isekai",
  "Studio Ghibli",
  "Anime Figures",
  "Light Novels",
  "Manhwa",
  "Webtoons",
  "VTubers",
  "Vocaloid",
  "J-Pop",
  "K-Pop",
  "K-Dramas",
  "Thrifting",
  "Urban Exploring",
  "Geocaching",
  "Birdwatching",
  "Stargazing",
  "Foraging",
  "Aquariums",
  "Houseplants",
  // Personality and character
  "Public Speaking",
  "Debating",
  "Volunteering",
  "Mentoring",
  "Teaching",
  "Community Organizing",
  "Tech Communities",
  "Entrepreneurship",
  "Startups",
  "Problem Solving",
  "Journaling",
  "Language Learning",
  "Trivia Nights",
  "Karaoke",
  "Improv Comedy",
  "Stand-up Comedy",
  "Podcasts",
  "Meditation",
  "Journalism",
  // Active and outdoors
  "Sports",
  "Travel",
  "Hiking",
  "Rock Climbing",
  "Cycling",
  "Running",
  "Swimming",
  "Martial Arts",
  "Yoga",
  "Dance",
  "Skateboarding",
  "Snowboarding",
  "Camping",
  "Fitness",
  // Everyday
  "Reading",
  "Coffee",
  "Tea",
  "Boba",
  "Foodie",
  "Movies",
  "Thrillers",
  "Sci-Fi",
  "Manga",
  "Cars",
  "Fashion Design",
  "Sneakers",
  "Gardening",
  "Pets",
  "Volleyball",
  "Badminton",
  "Soccer",
  "Basketball",
  // Collecting
  "Pokemon",
  "Pokemon Cards",
  "Trading Card Games",
  "Magic: The Gathering",
  "Yu-Gi-Oh!",
  "Collecting",
  "Vinyl Records",
  "CDs",
  "Cassettes",
  "Comic Books",
  "Manga Collecting",
  "Figurines",
  "Plushies",
  "Funko Pops",
  "Pins",
  "Stickers",
  "Keychains",
  "Stamps",
  "Coins",
  "Postcards",
  "Rocks and Minerals",
  "Fossils",
  "Seashells",
  "Pressed Flowers",
  "Model Kits",
  "Gundam",
  "LEGO",
  "Die-cast Cars",
  "Vintage Tech",
  "Cameras",
  "Watches",
  "Fountain Pens",
  "Stationery",
  "Sneaker Collecting",
  "Hats",
  "Patches",
  "Magnets",
  "Shot Glasses",
  "Snow Globes",
  "Action Figures",
  "Board Game Collecting",
  "Art Books",
  "Zines",
  "Concert Tickets",
  "Movie Props",
];

interface Option {
  value: string;
  label: string;
}

interface HobbiesSelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

export function HobbiesSelect({
  value,
  onChange,
  disabled = false,
  className,
}: HobbiesSelectProps) {
  const selected = value
    ? value.split(",").map((hobby) => ({ value: hobby, label: hobby }))
    : [];

  const predefinedOptions = PREDEFINED_HOBBIES.map((hobby) => ({
    value: hobby,
    label: hobby,
  }));

  const handleChange = (newValue: readonly Option[]) => {
    if (Array.isArray(newValue) && newValue.length <= 5) {
      const values = newValue.map((item) => item.value);
      onChange(values.join(","));
    }
  };

  return (
    <CreatableSelect
      isMulti
      instanceId="hobbies"
      name="hobbies"
      value={selected}
      onChange={handleChange}
      options={predefinedOptions}
      isDisabled={disabled}
      placeholder={`Search ${PREDEFINED_HOBBIES.length} options, or type your own`}
      noOptionsMessage={() => "Type to create a new hobby"}
      isSearchable
      isClearable
      classNames={{
        control: () => "min-h-[40px]!",
      }}
      styles={themedSelectStyles<Option, true>()}
      className={cn(
        "focus-visible:ring-primary/50 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden",
        className,
      )}
    />
  );
}

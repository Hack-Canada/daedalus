import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import { ApiResponse } from "@/types/api";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const isOrganizer = (role: UserRole) =>
  role === "organizer" || role === "admin";

export const isVolunteer = (role: UserRole) =>
  role === "organizer" || role === "admin" || role === "volunteer";

// Helper function for imitating a network request delay
export function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetcher<T>(
  url: string,
  options?: RequestInit,
): Promise<ApiResponse<T>> {
  const res = await fetch(url, options);

  if (!res.ok) {
    throw new Error("An error occurred while fetching the data.");
  }

  const data: ApiResponse<T> = await res.json();

  return data;
}

export const getAbsoluteUrl = (path: string) => {
  let baseUrl =
    process.env.NODE_ENV === "development"
      ? "http://localhost:3000"
      : process.env.NEXT_PUBLIC_APP_URL;

  return `${baseUrl}${path}`;
};

export function generateRandomCode(length: number): string {
  const digits = "0123456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += digits[Math.floor(Math.random() * digits.length)];
  }
  return code;
}

/**
 * Formats an array of strings into select options
 * @param options Array of strings to format
 * @returns Array of objects with value and label properties
 */
export const formatOptions = (options: string[]) => {
  return options.map((option) => ({
    value: option,
    label: option,
  }));
};

const TORONTO = "America/Toronto";

function asInstant(value: string | Date): Date {
  if (value instanceof Date) return value;
  const text = value.trim();
  if (
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) &&
    !/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(text)
  ) {
    return new Date(`${text.replace(" ", "T")}Z`);
  }
  return new Date(text);
}

export const formatDate = (date: string | Date) => {
  return asInstant(date).toLocaleString("en-US", {
    timeZone: TORONTO,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hour12: true,
  });
};

function selfCheck() {
  const shown = formatDate("2026-12-10T20:38:07.583Z");
  if (!shown.includes("3:38") || !shown.includes("PM")) throw new Error(shown);
  if (formatDate("2026-12-10 20:38:07.583") !== shown) {
    throw new Error("zone-less timestamp was not read as UTC");
  }
}

selfCheck();

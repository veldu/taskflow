import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Esta función une clases y resuelve conflictos de Tailwind
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
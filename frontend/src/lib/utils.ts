import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const APP_NAME = import.meta.env.VITE_APP_NAME || 'DuoGooses';
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

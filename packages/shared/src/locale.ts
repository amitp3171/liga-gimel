import { z } from 'zod';

/** Languages the app supports. Hebrew is the default for the first league. */
export const SUPPORTED_LOCALES = ['he', 'en'] as const;

export const localeSchema = z.enum(SUPPORTED_LOCALES);

export type Locale = z.infer<typeof localeSchema>;

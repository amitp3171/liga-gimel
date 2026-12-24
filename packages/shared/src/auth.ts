import { z } from 'zod';
import { localeSchema } from './locale';

export const PASSWORD_MIN_LENGTH = 8;
/** argon2 can hash anything, but an upper bound stops multi-megabyte "passwords". */
export const PASSWORD_MAX_LENGTH = 128;
export const DISPLAY_NAME_MIN_LENGTH = 2;
export const DISPLAY_NAME_MAX_LENGTH = 40;

/** Emails are compared case-insensitively: always trimmed and lowercased. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const displayNameSchema = z
  .string()
  .trim()
  .min(DISPLAY_NAME_MIN_LENGTH)
  .max(DISPLAY_NAME_MAX_LENGTH);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  locale: localeSchema.optional(),
});
export type RegisterInput = z.input<typeof registerSchema>;
export type RegisterData = z.output<typeof registerSchema>;

/**
 * Login only checks that a password was sent: length rules belong to
 * registration, and rejecting a short password early would reveal the rule
 * applied to an account.
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.input<typeof loginSchema>;
export type LoginData = z.output<typeof loginSchema>;

/** What the API returns about a user. Never includes the password hash. */
export const userDtoSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  locale: localeSchema,
  createdAt: z.iso.datetime(),
});
export type UserDto = z.infer<typeof userDtoSchema>;

export const authResponseSchema = z.object({
  accessToken: z.string().min(1),
  user: userDtoSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const refreshResponseSchema = z.object({
  accessToken: z.string().min(1),
});
export type RefreshResponse = z.infer<typeof refreshResponseSchema>;

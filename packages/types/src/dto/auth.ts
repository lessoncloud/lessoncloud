import { z } from 'zod';
import { ROLES, type Permission, type Role } from '../roles';

/** FR-2.1: email/password credentials; bcrypt cost ≥ 12 server-side (NFR-SEC.1). */
export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(200)
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a digit');

export const emailSchema = z.string().email().max(254).toLowerCase();

export const roleSchema = z.enum(ROLES);
export const roleListSchema = z.array(roleSchema).min(1);

/** FR-1.1 / UC-01: create a tenant and become its first TenantAdmin. */
export const registerSchema = z.object({
  organizationName: z.string().min(2).max(120),
  organizationSlug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens')
    .optional(),
  fullName: z.string().min(2).max(120),
  email: emailSchema,
  password: passwordSchema,
  /** The Terms of Service version the person ticked; written to the audit log. */
  termsVersion: z.string().max(20).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
  /** Cloudflare Turnstile token, required when the server has a Turnstile secret. */
  turnstileToken: z.string().max(2048).optional(),
  /** Optional explicit tenant when the user belongs to more than one (FR-1.4). */
  tenantId: z.string().uuid().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** FR-2.7: refresh tokens are rotated; changing a password kills all sessions. */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** A six-digit one-time code sent by email. */
export const emailCodeSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');

/** Ask for an email code before signing up or resetting a password. */
export const requestEmailCodeSchema = z.object({
  email: emailSchema,
  purpose: z.enum(['signup', 'password_reset']),
  turnstileToken: z.string().max(2048).optional(),
});
export type RequestEmailCodeInput = z.infer<typeof requestEmailCodeSchema>;

/** Forgotten password: prove the email with a code and choose a new password. */
export const resetPasswordSchema = z.object({
  email: emailSchema,
  code: emailCodeSchema,
  newPassword: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Signed-in password change, verified with a code sent to the account email. */
export const changePasswordWithCodeSchema = z.object({
  code: emailCodeSchema,
  newPassword: passwordSchema,
});
export type ChangePasswordWithCodeInput = z.infer<typeof changePasswordWithCodeSchema>;

/** FR-2.6 invitation acceptance: the invitee sets their name and password. */
export const acceptInviteSchema = z.object({
  token: z.string().min(20),
  fullName: z.string().min(2).max(120),
  password: passwordSchema,
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

/** Successful sign-in payload returned alongside the auth cookies (FR-2.3). */
export interface AuthResponse {
  readonly user: SessionUser;
  readonly accessTokenExpiresIn: number;
}

/** Sign-in that needs the user to pick a workspace first (FR-1.4, FR-2.2). */
export interface TenantSelectionResponse {
  readonly requiresTenantSelection: true;
  readonly tenants: readonly { id: string; name: string; slug: string }[];
}

/** The authenticated principal derived from the access token (§3.7). */
export interface AuthPrincipal {
  readonly userId: string;
  readonly tenantId: string;
  /** Roles held in the *active* tenant, re-read from the database on every request. */
  readonly roles: readonly Role[];
  readonly permissions: readonly Permission[];
  /** 'jwt' for cookie sessions, 'apikey' for machine-to-machine tokens (FR-2.5). */
  readonly authMethod: 'jwt' | 'apikey';
  readonly apiKeyId?: string;
  readonly isSuperAdmin: boolean;
  /** Set only where a closed student account is let in: why it is closed. */
  readonly consent?: 'waiting' | 'refused' | 'withdrawn';
  /** Viewer-role tokens are restricted to idempotent reads (§3.6). */
  readonly readOnly: boolean;
  /** Convenience fields for audit labels and UI headers. */
  readonly email: string;
  readonly fullName: string;
  readonly tenantName: string;
  readonly tenantKind: string;
  readonly tenantSlug: string;
}

/** Everything the browser needs to render the shell after sign-in (§6.1). */
export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly avatarUrl?: string | null;
  readonly activeTenantId: string;
  readonly tenants: readonly { id: string; name: string; slug: string; roles: string[] }[];
  readonly roles: string[];
  readonly permissions: readonly string[];
}

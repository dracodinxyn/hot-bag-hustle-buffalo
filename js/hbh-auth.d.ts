export type PlayerStats = {
  total_wealth?: number;
  total_cash_earned?: number;
  miles_driven?: number;
  drivers_count?: number;
  cars_count?: number;
  current_rate?: number;
  missions_completed?: number;
};

export type AuthOptions = {
  emailPassword: true;
  google: boolean;
  captcha: { enabled: boolean; siteKey: string | null };
  passwordReset: boolean;
};

export type SessionUser = { id: string; name: string; email: string; image?: string | null };

export type ApiResult<T = unknown> = { ok: boolean; status: number; data: T };

export type HbhClient = {
  getSession(): Promise<{ user: SessionUser | null; entry: unknown; options: AuthOptions }>;
  getAuthOptions(): Promise<AuthOptions>;
  signUpEmail(input: { name: string; email: string; password: string; captchaToken?: string }): Promise<ApiResult>;
  signInEmail(input: { email: string; password: string }): Promise<ApiResult>;
  signInGoogle(opts?: { callbackURL?: string }): Promise<ApiResult>;
  signOut(): Promise<ApiResult>;
  submitStats(stats: PlayerStats, extra?: { display_name?: string; play_time_seconds?: number; cheated?: boolean }): Promise<ApiResult>;
  resetRun(): Promise<ApiResult>;
  getLeaderboard(query?: { sort?: string; limit?: number }): Promise<ApiResult>;
  requestPasswordReset(email: string): Promise<ApiResult>;
  resetPassword(token: string, newPassword: string): Promise<ApiResult>;
  playAsGuest(): void;
  isGuest(): boolean;
  mountLoginScreen(el: HTMLElement, hooks?: { onSignedIn?: (session: unknown) => void; onGuest?: () => void; title?: string }): void;
};

export function createHbhClient(opts?: { baseUrl?: string }): HbhClient;
export function buildScoreBody(stats: PlayerStats, extra?: { display_name?: string; play_time_seconds?: number; cheated?: boolean }): { stats: PlayerStats; play_time_seconds?: number; display_name?: string; cheated?: true };
export const STAT_COLUMNS: readonly string[];

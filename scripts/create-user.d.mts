// Types for the pure helpers the unit tests import from create-user.mjs.
export function parseArgs(argv: string[]): Record<string, string | true>
export function parseEnvFile(text: string): Record<string, string>
export function resolveKeys(env: Record<string, string | undefined>): { url: string; anon?: string; secret?: string }
export function normalizePhone(raw?: string): string | null
export function generatePassword(len?: number): string
export function normalizeBusinessId(raw?: string | null): string | null

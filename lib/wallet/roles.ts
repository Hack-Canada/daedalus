export const WALLET_ROLES = [
  "hacker",
  "judge",
  "sponsor",
  "organizer",
  "admin",
] as const;
export type WalletRole = (typeof WALLET_ROLES)[number];

export function isWalletRole(role: string | null | undefined): role is WalletRole {
  return WALLET_ROLES.includes(role as WalletRole);
}

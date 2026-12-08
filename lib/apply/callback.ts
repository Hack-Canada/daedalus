const BLOCKED = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/email-verification",
];

const HOME = "/";

/** Same-origin path only. A missing or blocked callback opens home. */
export function safeCallbackUrl(value: string | null | undefined) {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    value.includes("://")
  ) {
    return HOME;
  }

  const path = value.split("?")[0];
  if (BLOCKED.some((page) => path === page || path.startsWith(`${page}/`))) {
    return HOME;
  }

  return value;
}

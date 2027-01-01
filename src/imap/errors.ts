export class MailClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailClientError";
  }
}

export function sanitizeImapError(error: unknown, secret: string): MailClientError {
  const rawMessage = error instanceof Error ? error.message : "Unexpected IMAP error";
  const redacted = secret.length > 0 ? rawMessage.split(secret).join("[REDACTED]") : rawMessage;

  const isAuthFailure =
    typeof error === "object" &&
    error !== null &&
    "authenticationFailed" in error &&
    Boolean((error as { authenticationFailed?: unknown }).authenticationFailed);

  if (isAuthFailure) {
    return new MailClientError(
      "IMAP authentication failed. Check STRATO_EMAIL and STRATO_PASSWORD.",
    );
  }

  return new MailClientError(`IMAP operation failed: ${redacted}`);
}

import { describe, expect, it } from "vitest";
import { MailClientError, sanitizeImapError } from "../../src/imap/errors.js";

describe("sanitizeImapError", () => {
  it("redacts secrets from IMAP error messages", () => {
    const error = sanitizeImapError(
      new Error("LOGIN failed with password super-secret-pw and super-secret-pw"),
      "super-secret-pw",
    );

    expect(error).toBeInstanceOf(MailClientError);
    expect(error.message).toBe(
      "IMAP operation failed: LOGIN failed with password [REDACTED] and [REDACTED]",
    );
    expect(error.message).not.toContain("super-secret-pw");
  });

  it("returns a generic auth failure message when authenticationFailed is true", () => {
    const authError = Object.assign(new Error("Invalid credentials: my-password"), {
      authenticationFailed: true,
    });

    const error = sanitizeImapError(authError, "my-password");

    expect(error).toBeInstanceOf(MailClientError);
    expect(error.message).toBe(
      "IMAP authentication failed. Check STRATO_EMAIL and STRATO_PASSWORD.",
    );
  });

  it("handles non-Error throwables safely", () => {
    const error = sanitizeImapError("raw string failure", "secret");

    expect(error).toBeInstanceOf(MailClientError);
    expect(error.message).toBe("IMAP operation failed: Unexpected IMAP error");
  });
});

import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("loads required credentials with secure Strato defaults", () => {
    const config = loadConfig({
      STRATO_EMAIL: "user@example.de",
      STRATO_PASSWORD: "super-secret-password",
    });

    expect(config).toEqual({
      email: "user@example.de",
      password: "super-secret-password",
      imapHost: "imap.strato.de",
      imapPort: 993,
      timeoutMs: 15_000,
    });
  });

  it("supports custom IMAP host, port, and timeout overrides", () => {
    const config = loadConfig({
      STRATO_EMAIL: "user@example.de",
      STRATO_PASSWORD: "super-secret-password",
      STRATO_IMAP_HOST: "mail.example.de",
      STRATO_IMAP_PORT: "1993",
      STRATO_IMAP_TIMEOUT_MS: "25000",
    });

    expect(config.imapHost).toBe("mail.example.de");
    expect(config.imapPort).toBe(1993);
    expect(config.timeoutMs).toBe(25_000);
  });

  it("fails cleanly without echoing secrets when configuration is invalid", () => {
    const secret = "do-not-leak-this-password";

    expect(() =>
      loadConfig({
        STRATO_EMAIL: "not-an-email",
        STRATO_PASSWORD: secret,
        STRATO_IMAP_HOST: "bad host with spaces",
      }),
    ).toThrowError(ConfigError);

    try {
      loadConfig({
        STRATO_EMAIL: "not-an-email",
        STRATO_PASSWORD: secret,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain("STRATO_EMAIL");
      expect((error as Error).message).not.toContain(secret);
    }
  });
});

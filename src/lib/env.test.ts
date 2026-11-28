import { describe, expect, it } from "vitest";
import { lerEnv } from "./env";

const MINIMO = {
  DATABASE_URL: "postgresql://x",
  SESSION_SECRET: "s".repeat(32),
  OTP_PEPPER: "p".repeat(32),
  CRON_SECRET: "c".repeat(16),
};

describe("lerEnv", () => {
  it("sobe com o .env de um deploy antigo que ainda tem SMS_PROVIDER", () => {
    const env = lerEnv({ ...MINIMO, SMS_PROVIDER: "console", SMS_FILE_PATH: ".e2e/sms.json" });

    expect(env.NOTIFICATION_CHANNEL).toBe("console");
  });

  it.each(["sms", "whatsapp"])("recusa o canal %s, que deixou de existir", (canal) => {
    expect(() => lerEnv({ ...MINIMO, NOTIFICATION_CHANNEL: canal })).toThrow(/NOTIFICATION_CHANNEL/);
  });
});

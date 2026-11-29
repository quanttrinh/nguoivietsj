import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

interface SentOtp {
  email: string;
  otp: string;
  type: "sign-in" | "email-verification" | "forget-password" | "change-email";
}

type SendOTP = (input: SentOtp) => Promise<void>;

interface CapturedOptions {
  plugins: {
    id: string;
    options?: { sendVerificationOTP?: SendOTP };
  }[];
  secret: string;
  baseURL: unknown;
  basePath: string;
  database: unknown;
}

const mocks = vi.hoisted(() => ({
  betterAuth: vi.fn<(options: CapturedOptions) => unknown>(),
  drizzle: vi.fn<(db: unknown, config: unknown) => unknown>(),
  drizzleAdapter: vi.fn<(db: unknown, config: unknown) => unknown>(),
  enqueueOtpCodeEmail: vi.fn<(env: unknown, input: unknown) => Promise<boolean>>(),
}));

vi.mock("better-auth/minimal", () => ({ betterAuth: mocks.betterAuth }));
vi.mock("drizzle-orm/d1", () => ({ drizzle: mocks.drizzle }));
vi.mock("@better-auth/drizzle-adapter/relations-v2", () => ({
  drizzleAdapter: mocks.drizzleAdapter,
}));
vi.mock("~/features/auth/server/email/otp", () => ({
  enqueueOtpCodeEmail: mocks.enqueueOtpCodeEmail,
}));

const { auth } = await import("~/features/auth/server/auth");

interface TestEnv {
  APP_DB: { name: string };
  BETTER_AUTH_SECRET: string;
  AUTH_PASSWORD_CONFIG: string;
}

function makeEnv(): TestEnv {
  return {
    APP_DB: { name: "app-db" },
    BETTER_AUTH_SECRET: "test-secret",
    AUTH_PASSWORD_CONFIG:
      '{"iterations":1000,"saltBytes":8,"keyBits":128,"prefix":"pbkdf2_test","pepper":"cGVwcGVyLXZhbHVlLTEyMzQ"}',
  };
}

function createAuthFor(env: TestEnv): ReturnType<typeof auth> {
  return auth(env);
}

function lastOptions(): CapturedOptions {
  const options = mocks.betterAuth.mock.lastCall?.[0];
  if (options === undefined) {
    throw new Error("betterAuth was not called");
  }
  return options;
}

function sendOtpFrom(options: CapturedOptions): SendOTP {
  const plugin = options.plugins.find((candidate) => candidate.id === "email-otp");
  const sendOTP = plugin?.options?.sendVerificationOTP;
  if (sendOTP === undefined) {
    throw new Error("email-otp sendVerificationOTP callback was not configured");
  }
  return sendOTP;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("__WORKER_ORIGIN__", "https://example.com");
  mocks.drizzle.mockReturnValue({ fakeDb: true });
  mocks.drizzleAdapter.mockReturnValue({ fakeAdapter: true });
  mocks.betterAuth.mockImplementation((options) => ({ options, marker: "auth-instance" }));
  mocks.enqueueOtpCodeEmail.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("auth", () => {
  test("returns the same Better Auth instance for the same environment", () => {
    const env = makeEnv();

    const first = createAuthFor(env);
    const second = createAuthFor(env);

    expect(second).toBe(first);
    expect(mocks.betterAuth).toHaveBeenCalledOnce();
  });

  test("wires the adapter, secret, and base path into Better Auth", () => {
    const env = makeEnv();
    createAuthFor(env);

    expect(mocks.drizzle).toHaveBeenCalledOnce();
    expect(mocks.drizzle.mock.calls[0]?.[0]).toBe(env.APP_DB);
    expect(mocks.drizzle.mock.calls[0]?.[1]).toHaveProperty("relations");
    expect(mocks.drizzle.mock.calls[0]?.[1]).toHaveProperty("logger");
    expect(mocks.drizzleAdapter).toHaveBeenCalledOnce();
    expect(mocks.drizzleAdapter.mock.calls[0]?.[0]).toEqual({ fakeDb: true });
    expect(mocks.drizzleAdapter.mock.calls[0]?.[1]).toHaveProperty("provider", "sqlite");
    const options = lastOptions();
    expect(options.database).toEqual({ fakeAdapter: true });
    expect(options.secret).toBe("test-secret");
    expect(options.baseURL).toBe("https://example.com");
    expect(options.basePath).toBe("/api/auth");
    expect(options.plugins.map((plugin) => plugin.id)).toContain("email-otp");
  });

  test("queues a sign-in code email from the plugin callback", async () => {
    const env = makeEnv();
    createAuthFor(env);
    const sendOTP = sendOtpFrom(lastOptions());

    await sendOTP({ email: "staff@example.com", otp: "123456", type: "sign-in" });

    expect(mocks.enqueueOtpCodeEmail).toHaveBeenCalledExactlyOnceWith(env, {
      email: "staff@example.com",
      code: "123456",
      expiresMinutes: 10,
    });
  });

  test("throws when the sign-in code email cannot be queued", async () => {
    createAuthFor(makeEnv());
    const sendOTP = sendOtpFrom(lastOptions());
    mocks.enqueueOtpCodeEmail.mockResolvedValueOnce(false);

    await expect(
      sendOTP({ email: "staff@example.com", otp: "123456", type: "sign-in" }),
    ).rejects.toThrow("Sign-in code email could not be queued");
  });
});

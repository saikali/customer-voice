import { describe, expect, it } from "vitest";
import { detectNoise } from "../pipeline/noise";

const customer = (text: string) => [{ role: "customer" as const, author: "A", text }];

describe("detectNoise", () => {
  it("flags auto-replies in several languages", () => {
    expect(detectNoise(customer("I am out of the office until Monday.")).reason).toBe("automated");
    expect(detectNoise(customer("Je suis absent jusqu'au 2 septembre.")).reason).toBe("automated");
    expect(detectNoise(customer("Ik ben afwezig tot en met vrijdag.")).reason).toBe("automated");
  });

  it("flags empty chats", () => {
    expect(detectNoise(customer("hi")).reason).toBe("empty");
    expect(detectNoise(customer(".")).reason).toBe("empty");
  });

  it("keeps a real complaint that mentions out-of-office replies", () => {
    // Regression: the first version of the rule matched "out of office" anywhere
    // and threw away this genuine product complaint.
    const result = detectNoise(
      customer("Out of office replies stop my sequences. Half of August my prospects were on holiday."),
    );
    expect(result.is_noise).toBe(false);
  });

  it("does not flag an automated-looking first message when a human follows up", () => {
    const messages = [
      { role: "customer" as const, author: "A", text: "I am out of the office until Monday." },
      {
        role: "customer" as const,
        author: "A",
        text: "Sorry, ignore that. My real question: why did my sequence stop?",
      },
    ];
    expect(detectNoise(messages).is_noise).toBe(false);
  });
});

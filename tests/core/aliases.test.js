import { describe, expect, it } from "vitest";

import { ALIAS_KINDS, AliasSession, createAliasSession } from "../../src/core/aliases.js";

function incrementingSaltFactory() {
  let invocation = 0;
  const factory = () => new Uint8Array([++invocation, 12, 34, 56]);
  return { factory, calls: () => invocation };
}

describe("AliasSession", () => {
  it("keeps aliases stable inside one session and counts each kind independently", () => {
    const session = createAliasSession({ saltFactory: () => new Uint8Array([1]) });

    expect(session.user("Alice")).toBe("User 01");
    expect(session.user("Alice")).toBe("User 01");
    expect(session.user("Bob")).toBe("User 02");
    expect(session.server("Example Guild")).toBe("Server A");
    expect(session.channel("general")).toBe("Channel 01");
    expect(session.directMessage("Alice")).toBe("DM 01");
    expect(session.category("Public channels")).toBe("Category 01");
    expect(session.alias(ALIAS_KINDS.CHANNEL, "support")).toBe("Channel 02");
    expect(session.size).toBe(7);
  });

  it("uses spreadsheet-style server labels after Server Z", () => {
    const session = new AliasSession({ saltFactory: () => new Uint8Array([2]) });
    let alias;

    for (let index = 1; index <= 27; index += 1) {
      alias = session.server(`Guild ${index}`);
    }

    expect(alias).toBe("Server AA");
  });

  it("clears all mappings, resets labels, and rotates session state", () => {
    const salt = incrementingSaltFactory();
    const session = createAliasSession({ saltFactory: salt.factory });

    expect(session.user("Alice")).toBe("User 01");
    expect(session.user("Bob")).toBe("User 02");
    expect(session.generation).toBe(0);
    expect(salt.calls()).toBe(1);

    session.clear();

    expect(session.size).toBe(0);
    expect(session.generation).toBe(1);
    expect(salt.calls()).toBe(2);
    expect(session.user("Alice")).toBe("User 01");
  });

  it("does not expose or serialize retained raw visible text", () => {
    const session = createAliasSession({ saltFactory: () => new Uint8Array([3]) });
    session.user("A raw display name that must not persist");

    expect(Object.keys(session)).toEqual([]);
    expect(JSON.stringify(session)).toBe("{}");
    expect(String(session)).not.toContain("A raw display name that must not persist");
  });

  it("rejects IDs and unsupported kinds instead of coercing them into retained keys", () => {
    const session = createAliasSession({ saltFactory: () => new Uint8Array([4]) });

    expect(() => session.get(ALIAS_KINDS.USER, 123456789012345678n)).toThrow(TypeError);
    expect(() => session.get("thread", "welcome")).toThrow(RangeError);
  });

  it("requires a usable salt source", () => {
    expect(() => new AliasSession({ saltFactory: () => new Uint8Array() })).toThrow(TypeError);
    expect(() => new AliasSession({ saltFactory: "not a function" })).toThrow(TypeError);
  });
});

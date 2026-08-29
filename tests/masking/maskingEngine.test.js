import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";

function collectFromRoots(roots, selector) {
  const matches = new Set();
  for (const root of roots) {
    if (root.matches?.(selector)) matches.add(root);
    root.querySelectorAll?.(selector).forEach((element) => matches.add(element));
  }
  return matches;
}

function createHandler({ id, attribute = `data-ss-surface-${id}`, flag = id, flags, process }) {
  return { attribute, flags: flags ?? [flag], id, label: id, process };
}

function createFrameHarness() {
  let nextId = 1;
  const callbacks = new Map();

  return {
    cancel(id) {
      callbacks.delete(id);
    },
    flush() {
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const callback of pending) callback(0);
    },
    get size() {
      return callbacks.size;
    },
    request(callback) {
      const id = nextId;
      nextId += 1;
      callbacks.set(id, callback);
      return id;
    },
  };
}

async function deliverMutationRecords() {
  await Promise.resolve();
  await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}

function reportById(engine) {
  return new Map(engine.getCoverageReport().map((entry) => [entry.id, entry]));
}

beforeEach(() => {
  document.body.replaceChildren();
});

test("one handler failure does not block independent surfaces", () => {
  const target = document.createElement("div");
  target.className = "working-target";
  document.body.append(target);

  const failing = createHandler({
    id: "failing",
    process() {
      throw new Error("simulated handler failure");
    },
  });
  const working = createHandler({
    id: "working",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".working-target")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [failing, working],
    getProtectionFlags: () => ({ failing: true, working: true }),
  });

  engine.start();

  const coverage = reportById(engine);
  expect(coverage.get("failing").status).toBe("Error");
  expect(coverage.get("working").status).toBe("Protected");
  expect(target.getAttribute(working.attribute)).toBe("conceal");
  engine.stop();
});

test("repeated refreshes do not duplicate marks or evidence", () => {
  const target = document.createElement("div");
  target.className = "identity";
  target.textContent = "Alice";
  document.body.append(target);

  const handler = createHandler({
    id: "identities",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".identity")) {
        const alias = context.createAlias("user", element.textContent);
        context.mark(element, "alias", "exact", alias);
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    aliasRegistry: { alias: () => "User 01" },
    getProtectionFlags: () => ({ identities: true }),
  });

  engine.start();
  engine.refresh();
  engine.refresh();

  const coverage = reportById(engine).get("identities");
  expect(coverage.exactMatches).toBe(1);
  expect(coverage.partialMatches).toBe(0);
  expect(target.getAttribute(handler.attribute)).toBe("alias");
  expect(target.getAttribute("data-ss-alias")).toBe("User 01");
  expect(target.textContent).toBe("Alice");
  engine.stop();
});

test("aggregate coverage remains partial without per-protection evidence attribution", () => {
  const target = document.createElement("div");
  target.className = "message-content";
  document.body.append(target);
  const flags = { messageText: true, replies: true };
  const handler = createHandler({
    id: "messages",
    flags: ["messageText", "replies"],
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message-content")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    getProtectionFlags: () => flags,
  });

  engine.start();
  let coverage = reportById(engine).get("messages");
  expect(coverage.status).toBe("Partially protected");
  expect(coverage.enabledFlags).toEqual(["messageText", "replies"]);
  expect(coverage.enabledFlagCount).toBe(2);
  expect(coverage.detail).toContain("evidence is not attributable per protection");
  expect(Object.isFrozen(engine.getCoverageReport())).toBe(true);
  expect(Object.isFrozen(coverage)).toBe(true);
  expect(Object.isFrozen(coverage.enabledFlags)).toBe(true);

  flags.replies = false;
  engine.refresh();
  coverage = reportById(engine).get("messages");
  expect(coverage.status).toBe("Protected");
  expect(coverage.enabledFlags).toEqual(["messageText"]);
  expect(coverage.enabledFlagCount).toBe(1);
  expect(coverage.detail).toContain("Unrecognized candidates cannot be detected");

  target.remove();
  engine.refresh();
  coverage = reportById(engine).get("messages");
  expect(coverage.status).toBe("Not present");
  expect(coverage.enabledFlags).toEqual(["messageText"]);
  expect(coverage.detail).toContain(
    "absence and an unrecognized current variant cannot be distinguished",
  );

  flags.messageText = false;
  engine.refresh();
  coverage = reportById(engine).get("messages");
  expect(coverage.status).toBe("Disabled");
  expect(coverage.enabledFlags).toEqual([]);
  expect(coverage.enabledFlagCount).toBe(0);
  engine.stop();
});

test("mutation roots are RAF-batched and bounded overflow coalesces to the scope", async () => {
  const frames = createFrameHarness();
  const processedRoots = [];
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      processedRoots.push([...roots]);
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    maxPendingNodes: 1,
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();
  expect(processedRoots).toHaveLength(1);

  const first = document.createElement("div");
  first.className = "message";
  const second = document.createElement("div");
  second.className = "message";
  document.body.append(first, second);
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  expect(processedRoots).toHaveLength(1);
  frames.flush();

  expect(processedRoots).toHaveLength(2);
  expect(processedRoots[1]).toEqual([document.body]);
  expect(first.getAttribute(handler.attribute)).toBe("conceal");
  expect(second.getAttribute(handler.attribute)).toBe("conceal");
  engine.stop();
});

test("an oversized child-list record processes its local parent without quadratic coalescing", async () => {
  const frames = createFrameHarness();
  const processedRoots = [];
  const list = document.createElement("section");
  document.body.append(list);
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      processedRoots.push([...roots]);
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    maxPendingNodes: 32,
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const containsSpy = vi.spyOn(Element.prototype, "contains");
  containsSpy.mockClear();
  const messages = Array.from({ length: 80 }, () => {
    const element = document.createElement("div");
    element.className = "message";
    return element;
  });
  list.append(...messages);
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  expect(containsSpy.mock.calls.length).toBeLessThan(20);
  frames.flush();
  expect(processedRoots.at(-1)).toEqual([list]);
  expect(messages.every((message) => message.getAttribute(handler.attribute) === "conceal")).toBe(
    true,
  );
  engine.stop();
});

test("many child-list records for one parent are compacted before containment checks", async () => {
  const frames = createFrameHarness();
  const processedRoots = [];
  const list = document.createElement("section");
  document.body.append(list);
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      processedRoots.push([...roots]);
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    maxPendingNodes: 32,
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const containsSpy = vi.spyOn(Element.prototype, "contains");
  containsSpy.mockClear();
  const messages = Array.from({ length: 80 }, () => {
    const element = document.createElement("div");
    element.className = "message";
    list.append(element);
    return element;
  });
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  expect(containsSpy.mock.calls.length).toBeLessThan(20);
  frames.flush();
  expect(processedRoots.at(-1)).toEqual([list]);
  expect(messages.every((message) => message.getAttribute(handler.attribute) === "conceal")).toBe(
    true,
  );
  engine.stop();
});

test("a multi-parent DOM burst compacts by parent before containment checks", async () => {
  const frames = createFrameHarness();
  const processedRoots = [];
  const lists = Array.from({ length: 4 }, () => document.createElement("section"));
  document.body.append(...lists);
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      processedRoots.push([...roots]);
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    maxPendingNodes: 32,
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const containsSpy = vi.spyOn(Element.prototype, "contains");
  containsSpy.mockClear();
  const messages = [];
  for (const list of lists) {
    for (let index = 0; index < 20; index += 1) {
      const element = document.createElement("div");
      element.className = "message";
      list.append(element);
      messages.push(element);
    }
  }
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  expect(containsSpy.mock.calls.length).toBeLessThan(30);
  frames.flush();
  expect(new Set(processedRoots.at(-1))).toEqual(new Set(lists));
  expect(messages.every((message) => message.getAttribute(handler.attribute) === "conceal")).toBe(
    true,
  );
  engine.stop();
});

test("an addition-only batch does not revalidate every retained mark", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const messages = Array.from({ length: 200 }, () => {
    const element = document.createElement("div");
    element.className = "message";
    return element;
  });
  document.body.append(...messages);
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const containsSpy = vi.spyOn(Element.prototype, "contains");
  containsSpy.mockClear();
  document.body.append(document.createElement("div"));
  await deliverMutationRecords();
  frames.flush();

  expect(containsSpy.mock.calls.length).toBeLessThan(20);
  expect(reportById(engine).get("messages").exactMatches).toBe(200);
  engine.stop();
});

test("a stripped mask attribute is repaired without leaving stale coverage", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const message = document.createElement("div");
  message.className = "message";
  document.body.append(message);
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();
  expect(message.getAttribute(handler.attribute)).toBe("conceal");

  message.removeAttribute(handler.attribute);
  document.body.append(document.createElement("div"));
  await deliverMutationRecords();
  frames.flush();

  expect(message.getAttribute(handler.attribute)).toBe("conceal");
  expect(reportById(engine).get("messages").exactMatches).toBe(1);
  engine.stop();
});

test("a mixed addition and removal batch marks new content and prunes detached evidence", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const removed = document.createElement("div");
  removed.className = "message";
  document.body.append(removed);
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const added = document.createElement("div");
  added.className = "message";
  removed.remove();
  document.body.append(added);
  await deliverMutationRecords();
  frames.flush();

  expect(removed.hasAttribute(handler.attribute)).toBe(false);
  expect(added.getAttribute(handler.attribute)).toBe("conceal");
  expect(reportById(engine).get("messages").exactMatches).toBe(1);
  engine.stop();
});

test("removing unrelated text does not scan all retained evidence", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const messages = Array.from({ length: 200 }, () => {
    const element = document.createElement("div");
    element.className = "message";
    return element;
  });
  const text = document.createTextNode("temporary");
  document.body.append(...messages, text);
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const containsSpy = vi.spyOn(Element.prototype, "contains");
  containsSpy.mockClear();
  text.remove();
  await deliverMutationRecords();

  expect(frames.size).toBe(0);
  expect(containsSpy.mock.calls).toHaveLength(0);
  expect(reportById(engine).get("messages").exactMatches).toBe(200);
  engine.stop();
});

test("a burst of removals scans each retained-mask parent once", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const container = document.createElement("div");
  const message = document.createElement("div");
  message.className = "message";
  const temporary = Array.from({ length: 100 }, () => document.createElement("span"));
  container.append(message, ...temporary);
  document.body.append(container);
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  const querySpy = vi.spyOn(container, "querySelector");
  querySpy.mockClear();
  for (const element of temporary) element.remove();
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  expect(querySpy).toHaveBeenCalledTimes(1);
  frames.flush();
  expect(message.getAttribute(handler.attribute)).toBe("conceal");
  engine.stop();
});

test("a relevant semantic attribute transition is remasked in the next frame", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, '[id^="message-content-"]')) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const target = document.createElement("span");
  target.id = "plain-content";
  target.textContent = "Private message";
  document.body.append(target);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();
  expect(target.hasAttribute(handler.attribute)).toBe(false);

  target.id = "message-content-1";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);

  frames.flush();
  expect(target.getAttribute(handler.attribute)).toBe("conceal");
  engine.stop();
});

test("an aria-level transition used by category selectors is observed", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "channels",
    process(roots, context) {
      for (const element of collectFromRoots(
        roots,
        '[role="heading"][aria-level]:not([aria-level="1"])',
      )) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const target = document.createElement("div");
  target.setAttribute("role", "heading");
  target.setAttribute("aria-level", "1");
  document.body.append(target);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ channels: true }),
  });
  engine.start();
  expect(target.hasAttribute(handler.attribute)).toBe(false);

  target.setAttribute("aria-level", "2");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);

  frames.flush();
  expect(target.getAttribute(handler.attribute)).toBe("conceal");
  engine.stop();
});

test("an in-place text update regenerates the alias without changing source text", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "identities",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".identity")) {
        const alias = context.createAlias("user", element.textContent);
        context.mark(element, "alias", "exact", alias);
      }
    },
  });
  const target = document.createElement("span");
  target.className = "identity";
  target.textContent = "Alice";
  document.body.append(target);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    aliasRegistry: {
      alias: (_kind, visibleText) => (visibleText === "Alice" ? "User 01" : "User 02"),
    },
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ identities: true }),
  });
  engine.start();
  expect(target.getAttribute("data-ss-alias")).toBe("User 01");

  target.firstChild.data = "Bob";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);

  frames.flush();
  expect(target.textContent).toBe("Bob");
  expect(target.getAttribute("data-ss-alias")).toBe("User 02");
  engine.stop();
});

test("semantic attribute and text records share one batch and ignore owned DOM", async () => {
  const frames = createFrameHarness();
  let batches = 0;
  const handler = createHandler({
    id: "notifications",
    process(roots, context) {
      batches += 1;
      for (const element of collectFromRoots(roots, '[role="status"]')) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const target = document.createElement("span");
  target.setAttribute("role", "status");
  target.textContent = "Connecting";
  const owned = document.createElement("div");
  owned.setAttribute("data-ss-owned", "settings");
  const ownedStatus = document.createElement("span");
  ownedStatus.textContent = "Owned status";
  owned.append(ownedStatus);
  document.body.append(target, owned);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ notifications: true }),
  });
  engine.start();
  expect(batches).toBe(1);

  target.setAttribute("aria-live", "polite");
  target.firstChild.data = "Connected";
  ownedStatus.setAttribute("role", "status");
  ownedStatus.firstChild.data = "Still owned";
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  frames.flush();
  expect(batches).toBe(2);
  expect(ownedStatus.hasAttribute(handler.attribute)).toBe(false);

  await deliverMutationRecords();
  expect(frames.size).toBe(0);
  engine.stop();
});

test("stop cancels a pending semantic-attribute batch", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, '[id^="message-content-"]')) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const target = document.createElement("span");
  target.id = "plain-content";
  document.body.append(target);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();

  target.id = "message-content-1";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);

  engine.stop();
  expect(frames.size).toBe(0);
  frames.flush();
  expect(target.hasAttribute(handler.attribute)).toBe(false);
});

test("stop cancels pending work, removes owned attributes, and is idempotent", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "identities",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".identity")) {
        const alias = context.createAlias("user", element.textContent);
        context.mark(element, "alias", "exact", alias);
      }
    },
  });
  const existing = document.createElement("div");
  existing.className = "identity";
  existing.textContent = "Alice";
  document.body.append(existing);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    aliasRegistry: { alias: () => "User 01" },
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ identities: true }),
  });
  engine.start();

  const pending = document.createElement("div");
  pending.className = "identity";
  pending.textContent = "Bob";
  document.body.append(pending);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);

  expect(engine.stop()).toBe(true);
  expect(engine.stop()).toBe(false);
  expect(frames.size).toBe(0);
  expect(document.querySelector(`[${handler.attribute}]`)).toBeNull();
  expect(document.querySelector("[data-ss-alias]")).toBeNull();

  const afterStop = document.createElement("div");
  afterStop.className = "identity";
  afterStop.textContent = "Carol";
  document.body.append(afterStop);
  await deliverMutationRecords();
  expect(frames.size).toBe(0);

  engine.start();
  expect(afterStop.getAttribute(handler.attribute)).toBe("alias");
  engine.stop();
});

test("a removal-only mutation prunes detached evidence in the next frame", async () => {
  const frames = createFrameHarness();
  const handler = createHandler({
    id: "messages",
    process(roots, context) {
      for (const element of collectFromRoots(roots, ".message")) {
        context.mark(element, "conceal", "exact");
      }
    },
  });
  const target = document.createElement("div");
  target.className = "message";
  document.body.append(target);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ messages: true }),
  });
  engine.start();
  expect(reportById(engine).get("messages").exactMatches).toBe(1);

  target.remove();
  await deliverMutationRecords();

  expect(frames.size).toBe(1);
  frames.flush();
  const coverage = reportById(engine).get("messages");
  expect(coverage.exactMatches).toBe(0);
  expect(coverage.totalMatches).toBe(0);
  expect(coverage.status).toBe("Not present");
  expect(target.hasAttribute(handler.attribute)).toBe(false);
  engine.stop();
});

test("a prune-only batch does not erase an unresolved handler error", async () => {
  const frames = createFrameHarness();
  let fail = true;
  const handler = createHandler({
    id: "profiles",
    process(roots) {
      if (fail && roots.length > 0) throw new Error("simulated profile failure");
    },
  });
  const removable = document.createElement("div");
  document.body.append(removable);

  const engine = createMaskingEngine({
    document,
    window,
    handlers: [handler],
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ profiles: true }),
  });
  engine.start();
  expect(reportById(engine).get("profiles").status).toBe("Error");

  removable.remove();
  await deliverMutationRecords();
  frames.flush();
  expect(reportById(engine).get("profiles").status).toBe("Error");

  fail = false;
  engine.refresh();
  expect(reportById(engine).get("profiles").status).toBe("Not present");
  engine.stop();
});

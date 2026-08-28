import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";

function collectFromRoots(roots, selector) {
  const matches = new Set();
  for (const root of roots) {
    if (root.matches?.(selector)) matches.add(root);
    root.querySelectorAll?.(selector).forEach((element) => matches.add(element));
  }
  return matches;
}

function createHandler({ id, attribute = `data-ss-surface-${id}`, flag = id, process }) {
  return { attribute, flags: [flag], id, label: id, process };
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

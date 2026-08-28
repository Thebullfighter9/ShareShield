export const ALIAS_KINDS = Object.freeze({
  USER: "user",
  SERVER: "server",
  CHANNEL: "channel",
  DIRECT_MESSAGE: "dm",
  CATEGORY: "category",
});

const KIND_SET = new Set(Object.values(ALIAS_KINDS));
const UINT_64_MASK = 0xffffffffffffffffn;
const FNV_PRIME_64 = 0x100000001b3n;
const FNV_OFFSET_1 = 0xcbf29ce484222325n;
const FNV_OFFSET_2 = 0x84222325cbf29ce4n;

function randomSalt() {
  const salt = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(salt);
    return salt;
  }

  // BetterDiscord runs in Electron, where crypto is normally available. This
  // fallback still avoids stable keys in restricted test or preview runtimes.
  let seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  for (let index = 0; index < salt.length; index += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    salt[index] = seed & 0xff;
  }
  return salt;
}

function copySalt(value) {
  if (value instanceof Uint8Array && value.length > 0) return new Uint8Array(value);
  if (ArrayBuffer.isView(value) && value.byteLength > 0) {
    return new Uint8Array(
      value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
    );
  }
  if (value instanceof ArrayBuffer && value.byteLength > 0) return new Uint8Array(value.slice(0));
  throw new TypeError("saltFactory must return a non-empty byte array");
}

function hashByte(state, byte) {
  return ((state ^ BigInt(byte)) * FNV_PRIME_64) & UINT_64_MASK;
}

function hashCodeUnit(state, codeUnit) {
  state = hashByte(state, codeUnit & 0xff);
  return hashByte(state, codeUnit >>> 8);
}

function saltedVisibleTextKey(salt, generation, kind, visibleText) {
  let first = FNV_OFFSET_1;
  let second = FNV_OFFSET_2;

  for (const byte of salt) {
    first = hashByte(first, byte);
    second = hashByte(second, byte ^ 0xa5);
  }

  for (let shift = 0; shift < 32; shift += 8) {
    const byte = (generation >>> shift) & 0xff;
    first = hashByte(first, byte);
    second = hashByte(second, byte ^ 0x5a);
  }

  first = hashByte(first, 0xff);
  second = hashByte(second, 0x00);

  for (let index = 0; index < kind.length; index += 1) {
    first = hashCodeUnit(first, kind.charCodeAt(index));
    second = hashCodeUnit(second, kind.charCodeAt(index) ^ 0x55aa);
  }

  first = hashByte(first, 0xfe);
  second = hashByte(second, 0x01);

  for (let index = 0; index < visibleText.length; index += 1) {
    const codeUnit = visibleText.charCodeAt(index);
    first = hashCodeUnit(first, codeUnit);
    second = hashCodeUnit(second, codeUnit ^ 0xa55a);
  }

  return `${first.toString(16).padStart(16, "0")}${second.toString(16).padStart(16, "0")}`;
}

function spreadsheetLetters(value) {
  let remaining = value;
  let result = "";

  while (remaining > 0) {
    remaining -= 1;
    result = String.fromCharCode(65 + (remaining % 26)) + result;
    remaining = Math.floor(remaining / 26);
  }

  return result;
}

function formatAlias(kind, value) {
  if (kind === ALIAS_KINDS.SERVER) return `Server ${spreadsheetLetters(value)}`;

  const number = String(value).padStart(2, "0");
  if (kind === ALIAS_KINDS.USER) return `User ${number}`;
  if (kind === ALIAS_KINDS.CHANNEL) return `Channel ${number}`;
  if (kind === ALIAS_KINDS.DIRECT_MESSAGE) return `DM ${number}`;
  return `Category ${number}`;
}

export class AliasSession {
  #aliases = new Map();
  #counters = new Map();
  #generation = 0;
  #salt;
  #saltFactory;

  constructor({ saltFactory = randomSalt } = {}) {
    if (typeof saltFactory !== "function") throw new TypeError("saltFactory must be a function");
    this.#saltFactory = saltFactory;
    this.#salt = copySalt(this.#saltFactory());
  }

  get generation() {
    return this.#generation;
  }

  get size() {
    return this.#aliases.size;
  }

  get(kind, visibleText) {
    if (!KIND_SET.has(kind)) throw new RangeError(`Unsupported alias kind: ${String(kind)}`);
    if (typeof visibleText !== "string") {
      throw new TypeError("Alias keys must be visible text strings; Discord IDs are not accepted");
    }

    const key = `${kind}:${saltedVisibleTextKey(this.#salt, this.#generation, kind, visibleText)}`;
    const existing = this.#aliases.get(key);
    if (existing !== undefined) return existing;

    const next = (this.#counters.get(kind) ?? 0) + 1;
    const alias = formatAlias(kind, next);
    this.#counters.set(kind, next);
    this.#aliases.set(key, alias);
    return alias;
  }

  alias(kind, visibleText) {
    return this.get(kind, visibleText);
  }

  user(visibleText) {
    return this.get(ALIAS_KINDS.USER, visibleText);
  }

  server(visibleText) {
    return this.get(ALIAS_KINDS.SERVER, visibleText);
  }

  channel(visibleText) {
    return this.get(ALIAS_KINDS.CHANNEL, visibleText);
  }

  directMessage(visibleText) {
    return this.get(ALIAS_KINDS.DIRECT_MESSAGE, visibleText);
  }

  category(visibleText) {
    return this.get(ALIAS_KINDS.CATEGORY, visibleText);
  }

  clear() {
    this.#aliases.clear();
    this.#counters.clear();
    this.#generation = (this.#generation + 1) >>> 0;
    this.#salt = copySalt(this.#saltFactory());
  }
}

export function createAliasSession(options) {
  return new AliasSession(options);
}

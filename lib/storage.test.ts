import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DICT_CACHE_KEY,
  STORAGE_ERROR_EVENT,
  STORAGE_FULL_KEY,
  TRANS_CACHE_KEY,
  capEntries,
  cleanupDeadKeys,
  clearStorageFullFlag,
  isQuotaError,
  markStorageFull,
  readStorageFullFlag,
  recoverStorageSpace,
  removeLs,
  writeLs,
} from "./storage";

function quotaError() {
  return Object.assign(new Error("quota exceeded"), { name: "QuotaExceededError" });
}

describe("isQuotaError", () => {
  it("recognizes quota error names on Error instances and plain objects", () => {
    expect(isQuotaError(quotaError())).toBe(true);
    expect(isQuotaError({ name: "NS_ERROR_DOM_QUOTA_REACHED" })).toBe(true);
  });

  it("rejects other errors and non-errors", () => {
    expect(isQuotaError(new Error("nope"))).toBe(false);
    expect(isQuotaError({ name: "TypeError" })).toBe(false);
    expect(isQuotaError(null)).toBe(false);
    expect(isQuotaError("QuotaExceededError")).toBe(false);
  });
});

describe("capEntries", () => {
  it("returns the same object when it fits", () => {
    const obj = { a: 1, b: 2 };
    expect(capEntries(obj, 2)).toBe(obj);
    expect(capEntries(obj, 5)).toBe(obj);
  });

  it("keeps the oldest-inserted keys up to the cap", () => {
    expect(capEntries({ a: 1, b: 2, c: 3 }, 2)).toEqual({ a: 1, b: 2 });
    expect(Object.keys(capEntries({ a: 1, b: 2, c: 3 }, 1))).toEqual(["a"]);
  });

  it("handles an empty map", () => {
    expect(capEntries({}, 3)).toEqual({});
  });
});

describe("writeLs", () => {
  const originalSetItem = Storage.prototype.setItem;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("writes and returns true on success", () => {
    expect(writeLs("k", "v")).toBe(true);
    expect(window.localStorage.getItem("k")).toBe("v");
  });

  it("drops regenerable caches and retries once after a quota error", () => {
    window.localStorage.setItem(DICT_CACHE_KEY, "dict");
    window.localStorage.setItem(TRANS_CACHE_KEY, "trans");
    const spy = vi.spyOn(Storage.prototype, "setItem");
    spy.mockImplementationOnce(() => {
      throw quotaError();
    });

    expect(writeLs("k", "v")).toBe(true);
    expect(window.localStorage.getItem("k")).toBe("v");
    expect(window.localStorage.getItem(DICT_CACHE_KEY)).toBeNull();
    expect(window.localStorage.getItem(TRANS_CACHE_KEY)).toBeNull();
    expect(readStorageFullFlag()).toBe(false);
  });

  it("flags the store full and emits an event when the retry fails", () => {
    const listener = vi.fn();
    window.addEventListener(STORAGE_ERROR_EVENT, listener);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (key === "big") throw quotaError();
      return originalSetItem.call(this, key, value);
    });

    expect(writeLs("big", "x")).toBe(false);
    expect(window.localStorage.getItem(STORAGE_FULL_KEY)).toBe("1");
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(STORAGE_ERROR_EVENT, listener);
  });

  it("returns false without flagging for a non-quota write error", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });

    expect(writeLs("k", "v")).toBe(false);
    expect(readStorageFullFlag()).toBe(false);
  });
});

describe("storage flags and cleanup", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("reads, clears and marks the full flag", () => {
    expect(readStorageFullFlag()).toBe(false);
    markStorageFull();
    expect(readStorageFullFlag()).toBe(true);
    clearStorageFullFlag();
    expect(readStorageFullFlag()).toBe(false);
  });

  it("removes disposable caches but keeps other keys", () => {
    window.localStorage.setItem(DICT_CACHE_KEY, "dict");
    window.localStorage.setItem(TRANS_CACHE_KEY, "trans");
    window.localStorage.setItem("keep", "1");

    recoverStorageSpace();

    expect(window.localStorage.getItem(DICT_CACHE_KEY)).toBeNull();
    expect(window.localStorage.getItem(TRANS_CACHE_KEY)).toBeNull();
    expect(window.localStorage.getItem("keep")).toBe("1");
  });

  it("removes dead keys and orphaned day state exactly once", () => {
    window.localStorage.setItem("cj-text-journal", "x");
    window.localStorage.setItem("cj-daystate-1", "x");
    window.localStorage.setItem("cj-daystate-migrated", "1");
    window.localStorage.setItem("cj-kept", "y");

    cleanupDeadKeys();
    expect(window.localStorage.getItem("cj-text-journal")).toBeNull();
    expect(window.localStorage.getItem("cj-daystate-1")).toBeNull();
    expect(window.localStorage.getItem("cj-daystate-migrated")).toBe("1");
    expect(window.localStorage.getItem("cj-cleanup-v1")).toBe("1");

    // A key reappearing after the first pass is left alone: migration is done.
    window.localStorage.setItem("cj-text-journal", "again");
    cleanupDeadKeys();
    expect(window.localStorage.getItem("cj-text-journal")).toBe("again");
  });

  it("removeLs does not throw for an absent key", () => {
    expect(() => removeLs("missing")).not.toThrow();
  });
});

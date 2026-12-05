import { describe, expect, it } from "vitest";
import {
  DICT_PROVIDERS,
  dictProviderForTarget,
  isDictProviderId,
  type DictProviderId,
} from "./dictProviders";

describe("DICT_PROVIDERS", () => {
  it("keys every provider by its own id", () => {
    for (const [key, provider] of Object.entries(DICT_PROVIDERS)) {
      expect(provider.id).toBe(key);
    }
  });

  it("maps each provider to its target language and API language", () => {
    expect(DICT_PROVIDERS.frdic.targetLang).toBe("fr");
    expect(DICT_PROVIDERS.frdic.language).toBe("fr");
    expect(DICT_PROVIDERS.godic.targetLang).toBe("de");
    expect(DICT_PROVIDERS.godic.language).toBe("de");
    expect(DICT_PROVIDERS.eudic.targetLang).toBe("en");
    expect(DICT_PROVIDERS.eudic.language).toBe("en");
  });
});

describe("dictProviderForTarget", () => {
  it("returns the provider matching a supported target language", () => {
    expect(dictProviderForTarget("fr")).toBe(DICT_PROVIDERS.frdic);
    expect(dictProviderForTarget("de")).toBe(DICT_PROVIDERS.godic);
    expect(dictProviderForTarget("en")).toBe(DICT_PROVIDERS.eudic);
  });

  it("returns null when no provider supports the target", () => {
    expect(dictProviderForTarget("zh")).toBeNull();
  });
});

describe("isDictProviderId", () => {
  it("accepts the known provider ids", () => {
    for (const id of ["frdic", "godic", "eudic"] as DictProviderId[]) {
      expect(isDictProviderId(id)).toBe(true);
    }
  });

  it("rejects everything else", () => {
    expect(isDictProviderId("other")).toBe(false);
    expect(isDictProviderId("")).toBe(false);
    expect(isDictProviderId(null)).toBe(false);
    expect(isDictProviderId(undefined)).toBe(false);
    expect(isDictProviderId(1)).toBe(false);
  });
});

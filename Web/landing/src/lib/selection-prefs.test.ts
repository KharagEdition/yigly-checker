import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { CLOSE_ON_OUTSIDE_KEY, readCloseOnOutsideClick, useCloseOnOutsideClick } from "./selection-prefs";

beforeEach(() => localStorage.clear());

describe("closeSelectionPopupOnOutsideClick", () => {
  it("is off by default and toggles for every user of the hook", () => {
    expect(readCloseOnOutsideClick()).toBe(false);
    const a = renderHook(() => useCloseOnOutsideClick());
    const b = renderHook(() => useCloseOnOutsideClick());
    expect(a.result.current[0]).toBe(false);
    act(() => a.result.current[1](true));
    expect(localStorage.getItem(CLOSE_ON_OUTSIDE_KEY)).toBe("1");
    expect(b.result.current[0]).toBe(true);
    act(() => b.result.current[1](false));
    expect(a.result.current[0]).toBe(false);
    expect(localStorage.getItem(CLOSE_ON_OUTSIDE_KEY)).toBeNull();
  });
});

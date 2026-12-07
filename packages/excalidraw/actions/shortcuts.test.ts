import en from "../locales/en.json";

import { getShortcutFromShortcutName } from "./shortcuts";

describe("selectSameType shortcut and label", () => {
  it("has a shortcut", () => {
    expect(getShortcutFromShortcutName("selectSameType")).not.toBe("");
  });

  it("has an English label", () => {
    expect(en.labels.selectSameType).toBe("Select same type");
  });
});

import { KEYS } from "@excalidraw/common";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard, Pointer } from "../tests/helpers/ui";
import { render } from "../tests/test-utils";

import { actionSelectSameType } from "./actionSelectSameType";

const { h } = window;

const selectedIds = () =>
  Object.keys(h.state.selectedElementIds)
    .filter((id) => h.state.selectedElementIds[id])
    .sort();

describe("actionSelectSameType", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  it("selects all elements sharing the type of the selection", () => {
    const rect1 = API.createElement({ type: "rectangle", id: "rect1" });
    const rect2 = API.createElement({ type: "rectangle", id: "rect2", x: 200 });
    const ellipse = API.createElement({ type: "ellipse", id: "ellipse" });
    API.setElements([rect1, rect2, ellipse]);
    API.setSelectedElements([rect1]);

    API.executeAction(actionSelectSameType);

    expect(selectedIds()).toEqual(["rect1", "rect2"]);
  });

  it("skips locked and deleted elements", () => {
    const rect1 = API.createElement({ type: "rectangle", id: "rect1" });
    const rect2 = API.createElement({ type: "rectangle", id: "rect2", x: 200 });
    const locked = API.createElement({
      type: "rectangle",
      id: "locked",
      locked: true,
    });
    const deleted = API.createElement({
      type: "rectangle",
      id: "deleted",
      isDeleted: true,
    });
    API.setElements([rect1, rect2, locked, deleted]);
    API.setSelectedElements([rect1]);

    API.executeAction(actionSelectSameType);

    // positive assertion too, so this can't pass just because nothing ran
    expect(selectedIds()).toEqual(["rect1", "rect2"]);
  });

  it("skips text bound to a container", () => {
    const text1 = API.createElement({ type: "text", id: "text1" });
    const bound = API.createElement({
      type: "text",
      id: "bound",
      containerId: "rect1",
    });
    const rect1 = API.createElement({ type: "rectangle", id: "rect1" });
    API.setElements([rect1, text1, bound]);
    API.setSelectedElements([text1]);

    API.executeAction(actionSelectSameType);

    expect(selectedIds()).toEqual(["text1"]);
  });

  it("selects every type present in a mixed selection", () => {
    const rect1 = API.createElement({ type: "rectangle", id: "rect1" });
    const rect2 = API.createElement({ type: "rectangle", id: "rect2", x: 200 });
    const ellipse1 = API.createElement({ type: "ellipse", id: "ellipse1" });
    const ellipse2 = API.createElement({
      type: "ellipse",
      id: "ellipse2",
      x: 200,
    });
    const diamond = API.createElement({ type: "diamond", id: "diamond" });
    API.setElements([rect1, rect2, ellipse1, ellipse2, diamond]);
    API.setSelectedElements([rect1, ellipse1]);

    API.executeAction(actionSelectSameType);

    expect(selectedIds()).toEqual(["ellipse1", "ellipse2", "rect1", "rect2"]);
  });

  it("is not available without a selection", () => {
    API.setElements([API.createElement({ type: "rectangle", id: "rect1" })]);
    API.setSelectedElements([]);

    expect(
      actionSelectSameType.predicate?.(h.elements, h.state, {}, h.app),
    ).toBe(false);

    API.executeAction(actionSelectSameType);

    expect(selectedIds()).toEqual([]);
  });

  it("can be undone", () => {
    const rect1 = API.createElement({ type: "rectangle", id: "rect1" });
    const rect2 = API.createElement({ type: "rectangle", id: "rect2", x: 200 });
    API.setElements([rect1, rect2]);
    // a click, unlike API.setSelectedElements, is recorded in history
    new Pointer("mouse").select(rect1);

    API.executeAction(actionSelectSameType);
    expect(selectedIds()).toEqual(["rect1", "rect2"]);

    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect(selectedIds()).toEqual(["rect1"]);
  });
});

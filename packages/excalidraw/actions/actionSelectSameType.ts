import { getNonDeletedElements } from "@excalidraw/element";
import { isTextElement } from "@excalidraw/element";

import { KEYS } from "@excalidraw/common";

import { CaptureUpdateAction } from "@excalidraw/history";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { selectGroupsForSelectedElements } from "../components/App.selection";

import { selectAllIcon } from "../components/icons";

import { register } from "./register";

export const actionSelectSameType = register({
  name: "selectSameType",
  label: "labels.selectSameType",
  icon: selectAllIcon,
  trackEvent: { category: "element" },
  viewMode: false,
  predicate: (elements, appState, _, app) =>
    !appState.selectedLinearElement?.isEditing &&
    app.scene.getSelectedElements(appState).length > 0,
  perform: (elements, appState, value, app) => {
    const selected = app.scene.getSelectedElements(appState);

    if (selected.length === 0 || appState.selectedLinearElement?.isEditing) {
      return false;
    }

    const types = new Set<ExcalidrawElement["type"]>(
      selected.map((element) => element.type),
    );

    const selectedElementIds = elements
      .filter(
        (element) =>
          !element.isDeleted &&
          !element.locked &&
          !(isTextElement(element) && element.containerId) &&
          types.has(element.type),
      )
      .reduce((map: Record<ExcalidrawElement["id"], true>, element) => {
        map[element.id] = true;
        return map;
      }, {});

    return {
      appState: {
        ...appState,
        ...selectGroupsForSelectedElements(
          {
            editingGroupId: null,
            selectedElementIds,
          },
          getNonDeletedElements(elements),
          appState,
          app,
        ),
        selectedLinearElement: null,
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    };
  },
  keyTest: (event) =>
    event[KEYS.CTRL_OR_CMD] &&
    event.shiftKey &&
    event.key.toLowerCase() === KEYS.A,
});

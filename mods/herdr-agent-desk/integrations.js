import { layout } from "herdr";

// A saved flag could outlive the companion mod or a layout switch.
export function inLayout(name, node = layout()) {
  return node?.content?.mod === name || Boolean(node?.children?.some(child => inLayout(name, child)));
}

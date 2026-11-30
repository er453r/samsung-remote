export type ElementConstructor<T extends Element> = abstract new (
  ...args: never[]
) => T;

export function getRequiredElement<T extends Element>(
  id: string,
  ctor: ElementConstructor<T>,
): T {
  const element = document.getElementById(id);
  if (element === null) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  if (!(element instanceof ctor)) {
    throw new Error(`DOM element #${id} did not match expected element type`);
  }
  return element;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

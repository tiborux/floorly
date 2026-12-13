// Small typed DOM helpers shared by the app modules.

/** `document.getElementById` for an element that is known to be in index.html; the caller states its type. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

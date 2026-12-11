/**
 * Kept out of components/NewsScreen.tsx on purpose: that file is a client module, and a server component that imports
 * a value (not a component) from a client module gets a client reference instead of the value. `slice(0, reference)` is
 * `slice(0, NaN)`, an empty list, and the server-rendered HTML silently lost every article.
 */
export const PAGE_SIZE = 20;

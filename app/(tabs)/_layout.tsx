import { Slot } from 'expo-router';

/**
 * The list (`/`) and the calendar (`/kalendar`) are two views of the same events, switched from the page
 * header. A `Slot` renders only the active one: with tabs both screens stay mounted, and on the web
 * `PageScrollView` lets page content overflow its scene, so the hidden view showed through below.
 */
export default function ViewsLayout() {
  return <Slot />;
}

/**
 * One name for a control, used twice.
 *
 * A button with only an icon on it needs two things that are easy to let drift
 * apart: `aria-label`, which a screen reader reads, and `title`, which is the
 * tooltip a mouse gets after resting on it. Written separately they eventually
 * disagree, and the version people can see is usually the one that goes stale.
 *
 * `title` on purpose rather than a tooltip of our own: the browser draws it
 * outside the page, so no overflow can clip it and no z-index can bury it, it
 * follows the reader's own timing and font size, and phones — where a hover
 * does not exist — simply ignore it instead of being handed a box that has to
 * be dismissed.
 *
 * Spread it: `<button {...labelled('Previous track')}>`.
 *
 * Only for controls with NO visible text. A tooltip that repeats a label
 * already on screen is noise, and covers the thing it is describing.
 */
export const labelled = (text: string) => ({ 'aria-label': text, title: text });

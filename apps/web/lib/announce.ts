export const ANNOUNCE_EVENT = 'kt:announce';

/** Says, visibly and to screen readers, that something just happened. */
export const announce = (message: string) => window.dispatchEvent(new CustomEvent(ANNOUNCE_EVENT, { detail: message }));

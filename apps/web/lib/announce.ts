export const ANNOUNCE_EVENT = 'vw:announce';

/** Says, visibly and to screen readers, that something just happened. */
export const announce = (message: string) => window.dispatchEvent(new CustomEvent(ANNOUNCE_EVENT, { detail: message }));

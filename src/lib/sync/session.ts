export const SESSION_KEY = 'luft-session';
/** True if this device was signed in when it was last used. */
export const hasSession = () => localStorage.getItem(SESSION_KEY) !== null;
/** True if the page was opened from a link in one of our emails. */
export const cameFromEmail = () => new URLSearchParams(location.search).has('code');

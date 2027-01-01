export const REFRESH = "app:refresh";

/** Reload this page's server data. Use this instead of router.refresh(), see Refresher. */
export const refreshPage = () => window.dispatchEvent(new Event(REFRESH));

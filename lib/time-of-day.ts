/** Formats an ISO date as a time of day, e.g. `14:03:27 UTC`. */
export const timeOfDay = (isoDate: string) => `${isoDate.slice(11, 19)} UTC`;

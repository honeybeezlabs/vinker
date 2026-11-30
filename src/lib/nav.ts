// Driving to the pickup point: Waze first (what most Israeli instructors drive with), Google Maps as
// the second option. Plain links: the phone opens the app when it is installed.
export const wazeLink = (place: string) => `https://waze.com/ul?q=${encodeURIComponent(place)}&navigate=yes`
export const mapsLink = (place: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`

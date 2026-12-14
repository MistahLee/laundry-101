/** Short place line for the eyebrow, such as "the household" or "the household · Example City". */
export function placeEyebrow(placeName: string, placeDetail: string): string {
  const detail = placeDetail.trim();
  return detail ? `${placeName} · ${detail}` : placeName;
}

/** Single-line place for a calendar location field. */
export function placeLine(placeName: string, placeDetail: string): string {
  const detail = placeDetail.trim();
  return detail ? `${placeName}, ${detail}` : placeName;
}

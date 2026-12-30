export function getSectionTabScrollDelta(
  containerLeft: number,
  containerRight: number,
  activeLeft: number,
  activeRight: number
): number {
  if (activeLeft < containerLeft) return activeLeft - containerLeft;
  if (activeRight > containerRight) return activeRight - containerRight;
  return 0;
}

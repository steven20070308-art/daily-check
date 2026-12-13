export function positionHeatmapScroller(scroller, hint, manuallyScrolled = false) {
  if (!scroller) return false;
  const canScroll = Number(scroller.scrollWidth) > Number(scroller.clientWidth) + 1;
  if (hint) hint.hidden = !canScroll;
  if (canScroll && !manuallyScrolled) scroller.scrollLeft = scroller.scrollWidth;
  return canScroll;
}

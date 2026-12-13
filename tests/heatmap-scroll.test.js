import test from 'node:test';
import assert from 'node:assert/strict';
import { positionHeatmapScroller } from '../src/ui/heatmapScroll.js';

test('heatmap starts at recent activity and shows the horizontal scroll hint when overflowed', () => {
  const scroller={scrollWidth:685,clientWidth:323,scrollLeft:0};
  const hint={hidden:true};
  assert.equal(positionHeatmapScroller(scroller,hint),true);
  assert.equal(scroller.scrollLeft,685);
  assert.equal(hint.hidden,false);
});

test('heatmap respects manual scrolling and hides the hint when it fits', () => {
  const scroller={scrollWidth:685,clientWidth:323,scrollLeft:221};
  const hint={hidden:true};
  assert.equal(positionHeatmapScroller(scroller,hint,true),true);
  assert.equal(scroller.scrollLeft,221);
  assert.equal(hint.hidden,false);
  scroller.scrollWidth=323;
  assert.equal(positionHeatmapScroller(scroller,hint),false);
  assert.equal(hint.hidden,true);
});

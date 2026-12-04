// 尺寸文字朝向（工程师确认的金例 13455 桩位放线检查图）：与站点书写顺序无关。
// 水平链（x 向）沿 +x 从左往右读；竖向链（z 向）沿 -z，即平面上从下往上读（文字逆时针转 90°）。
export function readingDirection(direction, axis) {
  const reading = direction.clone();
  const sign = axis === 'z' ? -1 : 1;
  if (reading[axis] * sign < 0) reading.negate();
  return reading;
}

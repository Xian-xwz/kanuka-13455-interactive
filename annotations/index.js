import level from './level.js';
import memberLabel from './member-label.js';
import grid from './grid.js';
import sectionMark from './section-mark.js';
import note from './note.js';
import schedule from './schedule.js';
import outline from './outline.js';

// 静态注册；加入种类只需增加模块和此处的条目，分发与共享排布保持通用。
export const renderers = { level, member_label: memberLabel, grid, section_mark: sectionMark, note, schedule, outline };
export function getRenderer(item, registry = renderers) {
 const renderer = Object.hasOwn(registry, item.kind) ? registry[item.kind] : undefined;
 if (!renderer) console.error('Unregistered annotation kind: ' + item.kind);
 return renderer;
}
export function dispatch(item, method, args = [], registry = renderers) {
 return getRenderer(item, registry)?.[method]?.(...args);
}

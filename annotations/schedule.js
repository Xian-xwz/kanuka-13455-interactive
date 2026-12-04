function drawTable(it, tables) {
const box = document.createElement('table');
box.style.cssText = 'border-collapse:collapse;background:rgba(255,255,255,.92);color:#111;font:600 12px/1.3 sans-serif;border:1.5px solid #111';
const cap = document.createElement('caption');
cap.textContent = it.title;
cap.style.cssText = 'font:700 13px sans-serif;padding:2px 6px;background:rgba(255,255,255,.92);border:1.5px solid #111;border-bottom:0';
box.append(cap);
const head = box.insertRow();
for (const c of it.columns) {
  const th = document.createElement('th');
  th.textContent = c;
  th.style.cssText = 'border:1px solid #111;padding:2px 6px;text-align:left';
  head.append(th);
}
for (const r of it.rows) {
  const tr = box.insertRow();
  for (const c of r) {
    const td = tr.insertCell();
    td.textContent = c;
    td.style.cssText = 'border:1px solid #111;padding:2px 6px';
  }
}
tables.append(box);

}
export default { kind: 'schedule', block: () => true, fixedObstacle: () => false, drawTable };

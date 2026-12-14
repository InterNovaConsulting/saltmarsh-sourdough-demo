// Fake Google services: a spreadsheet kept in memory and a lock.
function MockSheet(rows) { this.rows = rows.map(r => r.slice()); }
MockSheet.prototype.getDataRange = function () { const r = this.rows; return { getValues: () => r.map(x => x.slice()) }; };
MockSheet.prototype.getLastRow = function () { return this.rows.length; };
MockSheet.prototype.appendRow = function (row) { this.rows.push(row.slice()); };
function MockSpreadsheet(tabs) { this.tabs = {}; for (const k in tabs) this.tabs[k] = new MockSheet(tabs[k]); }
MockSpreadsheet.prototype.getSheetByName = function (n) { return this.tabs[n]; };

function MockLock() { this.held = false; this.log = []; this.failNext = false; }
MockLock.prototype.waitLock = function () {
  if (this.failNext) { this.failNext = false; throw new Error('Could not obtain lock'); }
  if (this.held) throw new Error('Lock already held (a real lock would make this caller wait)');
  this.held = true; this.log.push('lock');
};
MockLock.prototype.releaseLock = function () { this.held = false; this.log.push('release'); };
module.exports = { MockSpreadsheet, MockLock };
// Extra mock pieces for writing cells and tabs
const _origGet = MockSheet.prototype.getDataRange;
MockSheet.prototype.getLastColumn = function () { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); };
MockSheet.prototype.getRange = function (r, c, nr, nc) {
  const self = this;
  return { getValues: () => { const out = []; for (let i = 0; i < (nr || 1); i++) { const row = []; for (let j = 0; j < (nc || 1); j++) row.push((self.rows[r - 1 + i] || [])[c - 1 + j]); out.push(row); } return out; },
     clearContent: () => { for (let i = r - 1; i < self.rows.length; i++) self.rows[i] = []; self.rows = self.rows.filter((x, i) => i < r - 1 || x.length); }, setValue: v => { while (self.rows.length < r) self.rows.push([]); self.rows[r - 1][c - 1] = v; },
    setValues: vs => vs.forEach((row, i) => row.forEach((v, j) => { while (self.rows.length < r + i) self.rows.push([]); self.rows[r - 1 + i][c - 1 + j] = v; })) };
};
MockSheet.prototype.clearContents = function () { this.rows = []; };
MockSpreadsheet.prototype.insertSheet = function (n) { this.tabs[n] = new MockSheet([]); return this.tabs[n]; };

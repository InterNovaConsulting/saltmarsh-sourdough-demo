// Loads the real .gs files into a sandbox so tests run the same code as Apps Script.
const vm = require('vm'), fs = require('fs'), path = require('path');
function load(extra) {
  const ctx = vm.createContext(Object.assign({ console, Date, JSON, Math }, extra || {}));
  for (const f of ['core.gs', 'MemStore.gs', 'SheetStore.gs', 'Code.gs']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ctx, { filename: f });
  }
  vm.runInContext('this.Core = Core; this.MemStore = MemStore; this.SheetStore = SheetStore;', ctx);
  return ctx;
}
function csv(name) {
  const lines = fs.readFileSync(path.join(__dirname, '..', 'src', 'csv', name), 'utf8').trim().split('\n');
  const head = lines[0].split(',');
  return [head].concat(lines.slice(1).map(l => l.split(',')));
}
module.exports = { load, csv };

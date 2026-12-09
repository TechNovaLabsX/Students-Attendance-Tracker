'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = process.env.ATTENDANCE_TEST_SOURCE || readFileSync(join(__dirname, '..', 'script.js'), 'utf8');
const sample = JSON.parse(process.env.ATTENDANCE_TEST_FIXTURE || readFileSync(join(__dirname, '..', 'examples/sample-attendance.json'), 'utf8'));
const same = (value) => JSON.parse(JSON.stringify(value));

function boot(saved, search = '') {
  const nodes = new Map();
  const writes = [];
  class Node {
    constructor(tag) {
      this.tag = tag;
      this.value = '';
      this.children = [];
      this.events = {};
      this.classList = { toggle() {} };
    }
    replaceChildren() {
      this.children = [];
      this.value = '';
    }
    add(option) {
      if (!this.children.length) this.value = option.value;
      this.children.push(option);
    }
    append(...nodes) { this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    setAttribute() {}
    reset() {}
    querySelector(tag) { return this.query ??= new Node(tag); }
    querySelectorAll(tag) { return this.children.flatMap((x) => x.tag === tag ? [x] : x.querySelectorAll(tag)); }
    addEventListener(name, fn) { (this.events[name] ??= []).push(fn); }
    trigger(name, event = { preventDefault(){}, currentTarget: this }) {
      for (const fn of this.events[name] ?? []) fn(event);
    }
  }
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, new Node(id));
    return nodes.get(id);
  };
  get('period').value = 'month';
  get('goal').value = '75';
  const store = new Map();
  if (saved) store.set('technovalabsx.attendance.v1', JSON.stringify(saved));
  const ctx = vm.createContext({
    location:{search}, URLSearchParams,
    document: { getElementById: get, createElement: tag => new Node(tag) },
    localStorage: { getItem: key => store.get(key), setItem: (key,value) => {writes.push({key,value});store.set(key,value);} },
    Option: class { constructor(label,value) { this.label=label;this.value=value;} },
  });
  vm.runInContext(source, ctx);
  return { ctx, get, writes, evaluate: js => vm.runInContext(js, ctx) };
}
test('embedded seed exactly matches the importable fictional dataset', () => {
  const browser = boot();
  assert.deepEqual(same(browser.evaluate('({version:sampleVersion,...state})')), sample);
  assert.equal(browser.writes.length, 0);
});
test('first Student view shows real sample output for the documented month', () => {
  const { get } = boot();
  get('studentTab').onclick();
  get('studentTab').trigger('click');
  assert.equal(get('reportDate').value, '2026-01-15');
  assert.equal(get('result').textContent, '3 present · 1 absent · 75% attendance');
  assert.equal(get('absences').children[0].textContent, '2026-01-15');
  assert.match(get('goalStatus').textContent, /already meets 75%/);
  assert.equal(get('csvOut').disabled, false);
});
test('valid stored roster is not replaced or mixed with the sample', () => {
  const {get,writes,evaluate}=boot({students:[{id:'s9',name:'Fictional Saved'}],days:{}});
  assert.deepEqual(same(evaluate('state.students')), [{id:'s9',name:'Fictional Saved'}]);
  assert.equal(get('studentId').value,'s9');
  assert.equal(writes.length,0);
});
test('both date validation and local leap-year month boundaries are correct', () => {
  const {evaluate}=boot();
  assert.equal(evaluate('validDate("2028-02-29")'), true);
  assert.equal(evaluate('validDate("2026-02-29")'), false);
  assert.deepEqual(same(evaluate('interval("2028-02-10","month")')),['2028-02-01','2028-02-29']);
  assert.deepEqual(same(evaluate('interval("2026-01-01","week")')),['2025-12-29','2026-01-04']);
});
test('Computing changes clear its unmarked draft and preserve Science', () => {
  const {evaluate}=boot();
  assert.deepEqual(same(evaluate('mergeDepartmentMarks(state.days["2026-01-15"],departmentStudents("dcomputing"),new Map([["s1","present"]]))')), {s1:'present',s3:'present'});
});
test('attendance goals and end-of-period streak count marked dates', () => {
  const {evaluate}=boot();
  assert.equal(evaluate('remaining(2,4,75)'),4);
  assert.equal(evaluate('streak([["a","absent"],["b","present"],["c","absent"],["d","absent"]])'),2);
});
test('rejects a malformed backup rather than duplicating its records', () => {
  const {evaluate}=boot();
  assert.throws(() => evaluate('backupCheck({version:1,students:[{id:"s1",name:"A"},{id:"s1",name:"B"}],days:{}})'),/Invalid roster/);
  assert.throws(() => evaluate('backupCheck({version:1,students:[{id:"s1",name:"A"}],days:{"2026-01-01":{s2:"present"}}})'),/Invalid attendance/);
});
test('quick add respects the same roster cap as backup and enrollment', () => {
  const {get,writes}=boot({students:Array.from({length:500},(_,i)=>({id:'s'+i,name:'Fictional '+i})),days:{}});
  get('name').value='Fictional new';
  get('add').trigger('submit');
  assert.equal(writes.length,0);
  assert.match(get('feedback').textContent,/supports up to 500/);
});

test('read-only sample URL does not read or overwrite an existing local roster', () => {
  const { get, writes, evaluate } = boot({students:[{id:'s9',name:'Fictional Saved'}],days:{}},'?sample=1');
  assert.equal(get('sampleNotice').hidden, false);
  assert.equal(get('result').textContent, '3 present · 1 absent · 75% attendance');
  assert.equal(evaluate('persist({...state,days:{}})'), false);
  assert.equal(writes.length, 0);
});

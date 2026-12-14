import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { effectiveCareSlots, formatHour, hourShiftAt, setDateShifts, setHourShift, shiftsOnDate, validShift } from './hyatt-shifts.ts';

test('30-minute boundaries and invalid shifts', () => {
  assert.equal(validShift(14.5,20),true);
  assert.equal(validShift(14.25,20),false);
  assert.equal(validShift(20,20),false);
  assert.equal(validShift(-1,2),false);
});
test('date override removes and replaces weekly interval', () => {
  const weekly=[{day:4,start:10,end:18}];
  assert.deepEqual(shiftsOnDate('2026-11-26',weekly,[{date:'2026-11-26',start:10,end:18,off:true}]),[]);
  assert.deepEqual(shiftsOnDate('2026-11-26',weekly,[
    {date:'2026-11-26',start:10,end:18,off:true},
    {date:'2026-11-26',start:14.5,end:20}
  ]),[{day:4,start:14.5,end:20}]);
  assert.deepEqual(shiftsOnDate('2026-11-27',weekly,[]),[]);
});
test('Hyatt auto care fills only Unassigned; Sage remains unchanged', () => {
  assert.deepEqual(effectiveCareSlots([
    {start:8,end:10,carer:'Unassigned'},
    {start:10,end:16,carer:'Childcare'},
    {start:16,end:20,carer:'Unassigned'}
  ],[{start:10,end:18}]),[
    {start:8,end:10,carer:'Unassigned'},
    {start:10,end:16,carer:'Childcare'},
    {start:16,end:18,carer:'Lach',auto:true},
    {start:18,end:20,carer:'Unassigned'}
  ]);
});
test('manual care beats Hyatt auto care', () => {
  assert.deepEqual(effectiveCareSlots([{start:8,end:20,carer:'Youn'}],[{start:10,end:18}]),
    [{start:8,end:20,carer:'Youn'}]);
});

test('editing one date shift changes only that shift and keeps others', () => {
  const date='2027-01-10';
  const others=[{date:'2026-11-24',start:8,end:14}];
  const added=setDateShifts(date,[],others,[{start:10,end:18}]);
  assert.deepEqual(shiftsOnDate(date,[],added),[{day:0,start:10,end:18}]);
  // edit 10-18 -> 07:30-15:30
  const edited=setDateShifts(date,[],added,[{start:7.5,end:15.5}]);
  assert.deepEqual(shiftsOnDate(date,[],edited),[{day:0,start:7.5,end:15.5}]);
  assert.deepEqual(edited.filter(o=>o.date!==date),others);
  // add a second shift alongside
  const two=setDateShifts(date,[],edited,[{start:7.5,end:15.5},{start:19,end:22}]);
  assert.deepEqual(shiftsOnDate(date,[],two),[{day:0,start:7.5,end:15.5},{day:0,start:19,end:22}]);
});
test('date shifts replace the weekly routine for that date only', () => {
  const weekly=[{day:4,start:10,end:18}];
  const o=setDateShifts('2026-11-26',weekly,[],[{start:7.5,end:15.5}]);
  assert.deepEqual(shiftsOnDate('2026-11-26',weekly,o),[{day:4,start:7.5,end:15.5}]);
  assert.deepEqual(shiftsOnDate('2026-12-03',weekly,o),[{day:4,start:10,end:18}]);
  assert.deepEqual(shiftsOnDate('2026-11-26',weekly,setDateShifts('2026-11-26',weekly,[],[])),[]);
  assert.equal(formatHour(7.5),'07:30');
  assert.equal(formatHour(24),'24:00');
});

test("setHourShift edits one hour cell and merges (Issue #27)", () => {
  const base = [{ day: 4, start: 10, end: 18 }];
  assert.equal(hourShiftAt(base, 4, 10), "whole");
  assert.equal(hourShiftAt(base, 4, 18), "off");
  const cut = setHourShift(base, 4, 12, "off");
  assert.deepEqual(cut, [{ day: 4, start: 10, end: 12 }, { day: 4, start: 13, end: 18 }]);
  assert.deepEqual(setHourShift(cut, 4, 12, "whole"), base);
  const half = setHourShift([], 5, 7, "second");
  assert.deepEqual(half, [{ day: 5, start: 7.5, end: 8 }]);
  assert.equal(hourShiftAt(half, 5, 7), "second");
  assert.deepEqual(setHourShift(half, 5, 8, "whole"), [{ day: 5, start: 7.5, end: 9 }]);
  assert.deepEqual(setHourShift(base, 4, 17, "first"), [{ day: 4, start: 10, end: 17.5 }]);
});

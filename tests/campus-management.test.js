'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {test}=require('node:test');
const whole=process.env.ATTENDANCE_MGMT_SOURCE||fs.readFileSync(path.join(__dirname,'..','campus','app.js'),'utf8');
const stopAt=whole.indexOf("el('loginForm').addEventListener('submit',signin);");
assert.ok(stopAt>0);
const ctx=vm.createContext({});
vm.runInContext(whole.slice(0,stopAt),ctx);
const call=(fn,...args)=>JSON.parse(JSON.stringify(vm.runInContext(fn+'(...'+JSON.stringify(args)+')',ctx)));
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const D='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OTHER='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const TARGET='ffffffff-ffff-4fff-8fff-ffffffffffff';
const scope=(roles=[])=>({
 campuses:[{campus_id:A}],
 departments:[{campus_id:A,department_id:D},{campus_id:B,department_id:D}],
 campusMembers:roles.includes('principal')?[{campus_id:A,active:true,principal:true}]:[],
 departmentMembers:roles.filter(r=>r!=='principal').map(role=>({campus_id:A,department_id:D,active:true,role}))
});
test('principal can bootstrap the first department without any department selected',()=>{
 assert.deepEqual(call('allowedManagement',A,'',scope(['principal'])),['create-department']);
 assert.deepEqual(call('allowedManagement',A,D,scope(['principal'])),['create-department','appoint-hod','open-day']);
});
test('HOD gets only local enrollment, teacher assignment, and day opening',()=>{
 assert.deepEqual(call('allowedManagement',A,D,scope(['hod'])),['assign-teacher','enroll-student','open-day']);
 assert.deepEqual(call('allowedManagement',A,OTHER,scope(['hod'])),[]);
 assert.deepEqual(call('allowedManagement',B,D,scope(['hod'])),[]);
});
test('teacher, student, inactive HOD, and unknown action cannot create management payloads',()=>{
 for(const role of ['teacher','student'])assert.deepEqual(call('allowedManagement',A,D,scope([role])),[]);
 const s=scope(['hod']);s.departmentMembers[0].active=false;
 assert.deepEqual(call('allowedManagement',A,D,s),[]);
 assert.equal(call('managementPayload',{operation:'appoint-hod',campus:A,department:D,target:TARGET},['assign-teacher']),null);
 assert.equal(call('managementPayload',{operation:'unknown',campus:A},['unknown']),null);
});
test('student assignment normalizes the scoped payload and drops unrelated fields',()=>{
 assert.deepEqual(call('managementPayload',{operation:'enroll-student',campus:A,department:D,target:TARGET.toUpperCase(),name:' Synthetic Student ',roll:' qa/01 ',date:'2028-02-29'},['enroll-student']),{
  p_operation:'enroll-student',p_campus_id:A,p_department_id:D,p_target_user_id:TARGET,p_name:'Synthetic Student',p_roll_no:'QA/01',p_attendance_date:null});
});
test('department creation cannot attach a target or hidden date',()=>{
 assert.deepEqual(call('managementPayload',{operation:'create-department',campus:A,department:D,target:TARGET,name:' Computing ',roll:'A',date:'2028-02-29'},['create-department']),{
  p_operation:'create-department',p_campus_id:A,p_department_id:null,p_target_user_id:null,p_name:'Computing',p_roll_no:null,p_attendance_date:null});
});
test('malformed UUID, overlong display name, and bad roll do not reach the network',()=>{
 const p={operation:'enroll-student',campus:A,department:D,target:TARGET,name:'Synthetic',roll:'QA-1'};
 for (const overrides of [{target:'other'},{department:'other'},{name:'X'.repeat(121)},{roll:'not valid'},{name:'A\u0007B'}])
  assert.equal(call('managementPayload',{...p,...overrides},['enroll-student']),null);
});
test('attendance day action validates leap days and excludes account fields',()=>{
 const p={operation:'open-day',campus:A,department:D,target:TARGET,name:'Synthetic',roll:'QA-1'};
 assert.equal(call('managementPayload',{...p,date:'2026-02-29'},['open-day']),null);
 assert.deepEqual(call('managementPayload',{...p,date:'2028-02-29'},['open-day']),{
  p_operation:'open-day',p_campus_id:A,p_department_id:D,p_target_user_id:null,p_name:null,p_roll_no:null,p_attendance_date:'2028-02-29'});
});

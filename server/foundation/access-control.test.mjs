import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createAttendanceService, AccessDenied, validDate, normalizeRoll} from './service.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON;');
db.exec(schema);
const run=(sql,...p)=>db.prepare(sql).run(...p);
const one=(sql,...p)=>db.prepare(sql).get(...p);
for(const c of ['a','b'])for(const d of ['cs','ai']){
 if(d==='cs')run('INSERT INTO campus VALUES (?,?)',c,'Campus '+c);
 run('INSERT INTO department VALUES (?,?,?)',c,d,d);
}
const issuer='https://fixture.invalid';
const sessions=new Map();
function enroll(who,c,d,role,principal=0){
 if(!sessions.has(who)){
  run('INSERT INTO account VALUES (?)',who);
  run('INSERT INTO external_identity VALUES (?,?,?)',issuer,who,who);
  sessions.set(who,{issuer,subject:who});
 }
 if(!one('SELECT 1 FROM campus_membership WHERE campus_id=? AND account_id=?',c,who))
  run('INSERT INTO campus_membership VALUES (?,?,?,?)',c,who,1,principal);
 if(role)run('INSERT INTO department_membership VALUES (?,?,?,?,?)',c,d,who,role,1);
}
enroll('principal-a','a','cs',null,1);enroll('hod-a-cs','a','cs','hod');enroll('teacher-a-cs','a','cs','teacher');
enroll('s1a','a','cs','student');enroll('s2a','a','cs','student');enroll('s3a','a','ai','student');
enroll('teacher-b-cs','b','cs','teacher');enroll('s1b','b','cs','student');enroll('unscoped-a','a','cs',null);
function student(c,d,id,account,roll){
 run('INSERT INTO student_profile(campus_id,department_id,student_id,account_id,display_name,roll_no) VALUES (?,?,?,?,?,?)',c,d,id,account,'Student '+account,roll);
}
student('a','cs','1','s1a','R001');student('a','cs','2','s2a','R002');
student('a','ai','1','s3a','R001');student('b','cs','1','s1b','R001');
run('INSERT INTO student_image VALUES (?,?,?,?)','a','cs','1','private-a-1');
run('INSERT INTO student_image VALUES (?,?,?,?)','b','cs','1','private-b-1');
const date='2024-02-29';
for(const c of ['a','b'])run('INSERT INTO attendance_day VALUES (?,?,?)',c,'cs',date);
const mediaReads=[];
const svc=createAttendanceService({
 verifySession: async raw=>sessions.get(raw),
 transaction: async callback=>{
  db.exec('BEGIN IMMEDIATE;');
  try{
   const result=await callback({
    get:(sql,p)=>db.prepare(sql).get(...p),
    all:(sql,p)=>db.prepare(sql).all(...p),
    run:(sql,p)=>db.prepare(sql).run(...p)
   });
   db.exec('COMMIT;');return result;
  }catch(e){db.exec('ROLLBACK;');throw e;}
 },
 readPrivateImage: async key=>{mediaReads.push(key);return new Uint8Array([1])}
});
const a={campusId:'a',departmentId:'cs'},b={campusId:'b',departmentId:'cs'},ai={campusId:'a',departmentId:'ai'};
let checks=0;
function ok(v){assert.ok(v);checks++}
function eq(x,y){assert.equal(x,y);checks++}
async function denied(op){await assert.rejects(op,AccessDenied);checks++}
function fk(ops){assert.throws(ops,/FOREIGN KEY/);checks++}
function unique(ops){assert.throws(ops,/UNIQUE/);checks++}
eq((await svc.listStudents('principal-a',a)).length,2);
eq((await svc.listStudents('principal-a',ai)).length,1);
eq((await svc.listStudents('hod-a-cs',a)).length,2);
await denied(()=>svc.listStudents('hod-a-cs',ai));
await denied(()=>svc.listStudents('teacher-a-cs',b));
await denied(()=>svc.listStudents('teacher-b-cs',a));
await denied(()=>svc.listStudents('s1a',a));
await denied(()=>svc.listStudents('unscoped-a',a));
await denied(()=>svc.listStudents({issuer,subject:'principal-a',role:'principal'},a));
await denied(()=>svc.listStudents('s1a',{...a,role:'principal',accountId:'principal-a'}));
await denied(()=>svc.listStudents('principal-a',b));
await denied(()=>svc.listStudents('principal-a',{campusId:'a',departmentId:'missing'}));
const self=await svc.getStudent('s1a',a,'1');
eq(self.roll_no,'R001');ok(!Object.hasOwn(self,'account_id'));ok(!Object.hasOwn(self,'object_key'));
await denied(()=>svc.getStudent('s1a',a,'2'));
await denied(()=>svc.getStudent('s1a',ai,'1'));
await denied(()=>svc.getStudent('s1a',b,'1'));
await denied(()=>svc.getStudentImage('s1a',b,'1'));
eq(mediaReads.length,0);ok((await svc.getStudentImage('s1a',a,'1')) instanceof Uint8Array);
eq(mediaReads[0],'private-a-1');
await denied(()=>svc.setMark('s1a',a,'1',date,'present'));
await denied(()=>svc.setMark('principal-a',a,'1',date,'present'));
await denied(()=>svc.setMark('hod-a-cs',a,'1',date,'present'));
await denied(()=>svc.setMark('teacher-a-cs',b,'1',date,'present'));
await denied(()=>svc.setMark('teacher-a-cs',a,'1','2024-03-01','present'));
await assert.rejects(()=>svc.setMark('teacher-a-cs',a,'1','2023-02-29','present'),RangeError);checks++;
await svc.setMark('teacher-a-cs',a,'1',date,'absent');
await svc.setMark('teacher-a-cs',a,'1',date,'present');
await svc.setMark('teacher-b-cs',b,'1',date,'absent');
eq((await svc.readMarks('s1a',a,'1',date,date))[0].mark,'present');
eq((await svc.readMarks('s1b',b,'1',date,date))[0].mark,'absent');
eq(one('SELECT COUNT(*) AS n FROM attendance_mark').n,2);
await denied(()=>svc.readMarks('s2a',a,'1',date,date));
await denied(()=>svc.readMarks('teacher-a-cs',b,'1',date,date));
run("UPDATE department_membership SET active=0 WHERE campus_id='a' AND department_id='cs' AND account_id='teacher-a-cs'");
await denied(()=>svc.setMark('teacher-a-cs',a,'1',date,'absent'));
run("UPDATE campus_membership SET active=0 WHERE campus_id='a' AND account_id='s2a'");
await denied(()=>svc.getStudent('s2a',a,'2'));
run("UPDATE department_membership SET active=1 WHERE campus_id='a' AND department_id='cs' AND account_id='teacher-a-cs'");
await denied(()=>svc.setMark('teacher-a-cs',a,'2',date,'absent'));
enroll('s4a','a','cs','student');
unique(()=>student('a','cs','3','s4a','R001'));
fk(()=>student('a','ai','10','s1a','R010'));
fk(()=>run('INSERT INTO student_image VALUES (?,?,?,?)','b','cs','2','private-b-2'));
fk(()=>run('INSERT INTO attendance_mark(campus_id,department_id,attendance_date,student_id,mark,marked_by) VALUES (?,?,?,?,?,?)','a','cs',date,'2','absent','teacher-b-cs'));
fk(()=>run('INSERT INTO attendance_mark(campus_id,department_id,attendance_date,student_id,mark,marked_by) VALUES (?,?,?,?,?,?)','a','cs','2024-03-01','2','absent','teacher-a-cs'));
fk(()=>run('INSERT INTO attendance_mark(campus_id,department_id,attendance_date,student_id,mark,marked_by) VALUES (?,?,?,?,?,?)','b','cs',date,'2','absent','teacher-b-cs'));
eq(normalizeRoll(' r-004 '),'R-004');ok(validDate('2024-02-29'));ok(!validDate('2023-02-29'));
console.log(checks+' access-control, scope, privacy, date and foreign-key checks passed.');
db.close();

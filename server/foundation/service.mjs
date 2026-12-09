// Server-side only. Do not bundle this module or DB credentials into the website.
// verifySession must verify a configured issuer, signature, audience, expiration,
// revocation/session state per provider, and return verified issuer+subject.
// An origin/CSRF check for cookie-authenticated writes is the HTTP layer's job.
// No browser-provided role, account ID or campus grant is trusted.
// transaction(work) must execute work on one transaction and serialize writes with
// membership revocation; use serializable isolation or atomic equivalent. The
// provider adapter must turn '?' placeholders into bound SQL values, never
// interpolate them. The callback's query methods can be synchronous or async.
class AccessDenied extends Error {
  constructor(){super('Resource is not available.');this.name='AccessDenied'}
}
function need(ok){if(!ok)throw new AccessDenied()}
function opaque(value){return typeof value==='string'&&value.length>0&&value.length<=80}
function validDate(value){
  if(typeof value!=='string'||!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
function normalizeRoll(value){
  if(typeof value!=='string')throw TypeError('Roll number must be text.');
  const n=value.trim().toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9./-]{0,39}$/.test(n))throw TypeError('Invalid roll number.');
  return n;
}
const projection='campus_id, department_id, student_id, display_name, roll_no';
function createAttendanceService({verifySession,transaction,readPrivateImage}){
  if(typeof verifySession!=='function'||typeof transaction!=='function'||typeof readPrivateImage!=='function')throw TypeError('Real session, database and private media adapters are required.');
  async function scoped(session,scope,operation){
    const {campusId,departmentId}=scope||{};
    need(opaque(campusId)&&opaque(departmentId));
    const identity=await verifySession(session);
    need(typeof identity?.issuer==='string'&&identity.issuer.length>0&&identity.issuer.length<=300&&
      typeof identity?.subject==='string'&&identity.subject.length>0&&identity.subject.length<=250);
    return transaction(async db=>{
      const campus=await db.get('SELECT e.account_id, c.principal FROM external_identity e JOIN campus_membership c ON c.account_id=e.account_id WHERE e.issuer=? AND e.subject=? AND c.campus_id=? AND c.active=1', [identity.issuer,identity.subject,campusId]);
      need(campus);
      const roles=new Set((await db.all('SELECT role FROM department_membership WHERE campus_id=? AND department_id=? AND account_id=? AND active=1',[campusId,departmentId,campus.account_id])).map(x=>x.role));
      const staff=Number(campus.principal)===1||roles.has('hod')||roles.has('teacher');
      const student=roles.has('student');
      need(staff||student);
      const department=await db.get('SELECT department_id FROM department WHERE campus_id=? AND department_id=?',[campusId,departmentId]);
      need(department);
      return operation(db,{keys:[campusId,departmentId],accountId:campus.account_id,roles,staff,student});
    });
  }
  async function target(db,access,studentId,staffOnly=false){
    need(opaque(studentId)&&(!staffOnly||access.staff));
    const row=await db.get('SELECT '+projection+', account_id FROM student_profile WHERE campus_id=? AND department_id=? AND student_id=?',[...access.keys,studentId]);
    need(row&&(access.staff||(access.student&&row.account_id===access.accountId)));
    const {account_id,...safe}=row;
    return safe;
  }
  return Object.freeze({
    listStudents(session,scope){return scoped(session,scope,async (db,a)=>{
      need(a.staff);
      return db.all('SELECT '+projection+' FROM student_profile WHERE campus_id=? AND department_id=? ORDER BY roll_no',a.keys);
    })},
    getStudent(session,scope,studentId){return scoped(session,scope,(db,a)=>target(db,a,studentId))},
    readMarks(session,scope,studentId,start,end){return scoped(session,scope,async (db,a)=>{
      await target(db,a,studentId);
      if(!validDate(start)||!validDate(end)||start>end)throw RangeError('Invalid date range.');
      return db.all('SELECT attendance_date, mark FROM attendance_mark WHERE campus_id=? AND department_id=? AND student_id=? AND attendance_date BETWEEN ? AND ? ORDER BY attendance_date',[...a.keys,studentId,start,end]);
    })},
    setMark(session,scope,studentId,date,mark){return scoped(session,scope,async (db,a)=>{
      need(a.roles.has('teacher'));
      await target(db,a,studentId,true);
      if(!validDate(date)||!['present','absent'].includes(mark))throw RangeError('Invalid attendance date or mark.');
      const keys=[...a.keys,date,studentId];
      const day=await db.get('SELECT attendance_date FROM attendance_day WHERE campus_id=? AND department_id=? AND attendance_date=?',[...a.keys,date]);
      const enrolled=await db.get("SELECT 1 AS enabled FROM student_profile p JOIN department_membership m ON m.campus_id=p.campus_id AND m.department_id=p.department_id AND m.account_id=p.account_id AND m.role='student' JOIN campus_membership c ON c.campus_id=p.campus_id AND c.account_id=p.account_id WHERE p.campus_id=? AND p.department_id=? AND p.student_id=? AND m.active=1 AND c.active=1",[...a.keys,studentId]);
      need(day&&enrolled);
      const old=await db.get('SELECT mark FROM attendance_mark WHERE campus_id=? AND department_id=? AND attendance_date=? AND student_id=?',keys);
      if(old)await db.run('UPDATE attendance_mark SET mark=?, marked_by=? WHERE campus_id=? AND department_id=? AND attendance_date=? AND student_id=?',[mark,a.accountId,...keys]);
      else await db.run('INSERT INTO attendance_mark(campus_id,department_id,attendance_date,student_id,mark,marked_by) VALUES (?,?,?,?,?,?)',[...keys,mark,a.accountId]);
      return {attendance_date:date,mark};
    })},
    async getStudentImage(session,scope,studentId){
      const key=await scoped(session,scope,async (db,a)=>{
        await target(db,a,studentId);
        const stored=await db.get('SELECT object_key FROM student_image WHERE campus_id=? AND department_id=? AND student_id=?',[...a.keys,studentId]);
        need(stored&&typeof stored.object_key==='string');
        return stored.object_key;
      });
      // Stream real private bytes, not a URL/key. Disable public caching and set
      // the permitted image content type in the HTTP adapter. Storage must be private.
      return readPrivateImage(key);
    }
  });
}

export {createAttendanceService, AccessDenied, validDate, normalizeRoll};

'use strict';
const el=id=>document.getElementById(id);
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const markNames=Object.freeze({present:'Present',absent:'Absent'});
const recordFields=Object.freeze({attendance_campuses:'campus_id,campus_name',attendance_departments:'campus_id,department_id,department_name',attendance_campus_memberships:'campus_id,user_id,active,principal',attendance_department_memberships:'campus_id,department_id,user_id,role,active',attendance_students:'campus_id,department_id,student_id,display_name,roll_no,active',attendance_days:'campus_id,department_id,attendance_date',attendance_marks:'campus_id,department_id,attendance_date,student_id,mark,marked_at'});
class AppError extends Error{constructor(message,status=0){super(message);this.status=status}}
function checkedConfig(raw){
 if(!raw||typeof raw.url!=='string'||typeof raw.publishableKey!=='string')throw Error('Missing configuration');
 const origin=new URL(raw.url);
 if(origin.protocol!=='https:'||!/^[a-z0-9]{20}\.supabase\.co$/.test(origin.hostname)||origin.port||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||!/^sb_publishable_[A-Za-z0-9_-]{16,128}$/.test(raw.publishableKey))throw Error('Invalid configuration');
 return {url:origin.origin,publishableKey:raw.publishableKey};
}
function dateValue(d){const pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function validDate(value){if(!/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(value))return false;const [y,m,d]=value.split('-').map(Number);return dateValue(new Date(y,m-1,d,12))===value}
function dailyStats(students,marks){
 const verified=new Map(marks.filter(m=>Object.hasOwn(markNames,m.mark)).map(m=>[m.student_id,m.mark]));
 const counts={present:0,absent:0,total:students.length,unmarked:0};
 for(const s of students){const mark=verified.get(s.student_id);counts[mark||'unmarked']++}return {counts,verified};
}
function roleFor(campus,department,scope){
 const roles=new Set();
 if(scope.campusMembers.some(r=>r.campus_id===campus&&r.active===true&&r.principal===true))roles.add('principal');
 scope.departmentMembers.filter(r=>r.campus_id===campus&&r.department_id===department&&r.active===true&&['hod','teacher','student'].includes(r.role)).forEach(r=>roles.add(r.role));
 return roles;
}
const managementActions=Object.freeze({
 'create-department':'Create department','appoint-hod':'Appoint head of department',
 'assign-teacher':'Assign teacher','enroll-student':'Enroll student','open-day':'Open attendance date'
});
function allowedManagement(campus,department,scope){
 if(!UUID.test(campus)||!scope.campuses.some(x=>x.campus_id===campus))return [];
 const inDepartment=UUID.test(department)&&scope.departments.some(x=>x.campus_id===campus&&x.department_id===department);
 const roles=roleFor(campus,inDepartment?department:'',scope);
 const out=[];
 if(roles.has('principal')){out.push('create-department');if(inDepartment)out.push('appoint-hod')}
 if(inDepartment&&roles.has('hod'))out.push('assign-teacher','enroll-student');
 if(inDepartment&&(roles.has('principal')||roles.has('hod')))out.push('open-day');
 return out;
}
function managementPayload({operation,campus,department,target,name,roll,date},allowed){
 if(!allowed.includes(operation)||!Object.hasOwn(managementActions,operation)||!UUID.test(campus))return null;
 const body={p_operation:operation,p_campus_id:campus,p_department_id:null,p_target_user_id:null,p_name:null,p_roll_no:null,p_attendance_date:null};
 const cleanName=typeof name==='string'?name.trim():'';
 if(operation!=='create-department'){if(!UUID.test(department))return null;body.p_department_id=department}
 if(operation==='create-department'||operation==='enroll-student'){
  if(!cleanName||Array.from(cleanName).length>120||/[\u0000-\u001f\u007f-\u009f]/.test(cleanName))return null;
  body.p_name=cleanName;
 }
 if(['appoint-hod','assign-teacher','enroll-student'].includes(operation)){
  if(typeof target!=='string'||!UUID.test(target.trim()))return null;
  body.p_target_user_id=target.trim().toLowerCase();
 }
 if(operation==='enroll-student'){
  const cleanRoll=typeof roll==='string'?roll.trim().toUpperCase():'';
  if(!/^[A-Z0-9][A-Z0-9./-]{0,39}$/.test(cleanRoll))return null;
  body.p_roll_no=cleanRoll;
 }
 if(operation==='open-day'){if(!validDate(date))return null;body.p_attendance_date=date}
 return body;
}
function syncManagementFields(){
 const chosen=el('manageAction').value;
 const tech=token&&writes===0&&!el('management').hidden;
 const target=['appoint-hod','assign-teacher','enroll-student'].includes(chosen);
 const name=['create-department','enroll-student'].includes(chosen);
 const roll=chosen==='enroll-student',day=chosen==='open-day';
 for(const [id,field,on] of [['manageTarget','manageTargetField',target],['manageName','manageNameField',name],['manageRoll','manageRollField',roll]]){
  el(field).hidden=!on;el(id).disabled=!tech||!on;el(id).required=on;
 }
 el('manageNameLabel').textContent=chosen==='enroll-student'?'Student display name':'Department name';
 el('manageDay').hidden=!day;
 el('manageDay').textContent=day&&validDate(el('date').value)?'Selected attendance date: '+el('date').value:'Choose a valid date in the attendance filters.';
 el('manageAction').disabled=!tech;
 el('submitManage').disabled=!tech||!chosen||(day&&!validDate(el('date').value));
}
function syncManagement(){
 const options=token?allowedManagement(el('campus').value,el('department').value,access):[];
 el('management').hidden=!options.length;
 showOptions(el('manageAction'),options.map(id=>({id,name:managementActions[id]})),'id','name','No actions available',el('manageAction').value);
 syncManagementFields();
}
function clearManagement(){for(const id of ['manageTarget','manageName','manageRoll'])el(id).value='';setMessage('manageStatus','')}
async function submitManagement(event){
 event.preventDefault();if(!token||writes||el('management').hidden)return;
 const life=epoch,auth=token,signal=sessionAbort.signal,campus=el('campus').value,department=el('department').value;
 const allowed=allowedManagement(campus,department,access);
 const body=managementPayload({operation:el('manageAction').value,campus,department,target:el('manageTarget').value,name:el('manageName').value,roll:el('manageRoll').value,date:el('date').value},allowed);
 if(!body||body.p_target_user_id===userId){setMessage('manageStatus','Check the selected scope and fields. Use a different existing campus member for assignments.',true);return}
 writes++;syncActions();
 setMessage('manageStatus','Applying the selected action…');
 try{
  await request('/rest/v1/rpc/attendance_manage_department',{method:'POST',auth,signal,body});
  if(life!==epoch)return;
  clearManagement();
  await loadAccess();
  if(life!==epoch)return;
  setMessage('manageStatus','Saved. If the updated view is not shown, refresh campus access.');
 }catch(error){
  if(life!==epoch)return;
  if(error.status===401){expire();return}
  const message=error.status===409?'A department, account assignment or roll number already exists. No changes were applied.':error.status===403?'This action is not allowed for the chosen campus, department or member.':'Could not confirm this change. Refresh campus access before trying again. '+error.message;
  setMessage('manageStatus',message,true);
 }finally{if(life===epoch){writes--;syncActions();if(active)showRoster()}}
}
let config=null,token='',userId='',epoch=0,requestVersion=0,expiry=null,sessionAbort=null,writes=0;
let access={campuses:[],departments:[],campusMembers:[],departmentMembers:[]},active=null;
const emptyAccess=()=>({campuses:[],departments:[],campusMembers:[],departmentMembers:[]});
function setMessage(id,value,isError=false){const target=el(id);target.textContent=value;target.classList.toggle('error',isError)}
function stopInMemory(){
 const retiring=token;epoch++;requestVersion++;if(expiry!==null){clearTimeout(expiry);expiry=null}if(sessionAbort)sessionAbort.abort();sessionAbort=null;token='';userId='';active=null;writes=0;access=emptyAccess();
 el('loginForm').reset();el('signin').disabled=!config;el('dashboard').hidden=true;el('signout').hidden=true;el('login').hidden=false;el('recordArea').hidden=true;el('controls').hidden=true;el('management').hidden=true;el('manageAction').replaceChildren();clearManagement();el('scope').textContent='';el('campus').replaceChildren();el('department').replaceChildren();el('rosterBody').replaceChildren();el('search').value='';el('rosterDetail').textContent='';el('caption').textContent='Attendance records';el('emptyRoster').textContent='';el('emptyRoster').hidden=true;
 for(const id of ['present','absent','total','unmarked'])el(id).textContent='0';
 for(const id of ['workspaceStatus','markStatus','signinStatus'])setMessage(id,'');return retiring;
}
function expire(){stopInMemory();setMessage('signinStatus','Your session ended. Sign in again to continue.');el('email').focus()}
async function request(path,{method='GET',body,auth=token,signal,signIn=false}={}){
 if(!config)throw new AppError('Campus authentication is not configured.');
 const headers={apikey:config.publishableKey,Accept:'application/json'};
 if(auth)headers.Authorization='Bearer '+auth;
 if(path.startsWith('/rest/v1/'))headers[method==='GET'?'Accept-Profile':'Content-Profile']='public';
 if(body!==undefined)headers['Content-Type']='application/json';
 const timeout=new AbortController();const timer=setTimeout(()=>timeout.abort(),12000);
 const abort=()=>timeout.abort();if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 try{
  const resp=await fetch(config.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:timeout.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  if(!resp.ok){
   if(resp.status===429)throw new AppError('Too many requests. Wait a little, then try again.',429);
   if(signIn&&(resp.status===400||resp.status===401||resp.status===422)){throw new AppError('Sign-in failed. Check your credentials or ask your campus administrator to verify your account.',resp.status)}
   if(resp.status===401)throw new AppError('Your session ended. Sign in again.',401);
   if(resp.status===403)throw new AppError('Your account does not have permission for this action.',403);
   throw new AppError(signIn?'Campus authentication is unavailable. Ask your campus administrator if this continues.':'The attendance service could not complete the request.',resp.status);
  }
  if(resp.status===204)return null;
  const text=await resp.text();return text?JSON.parse(text):null;
 }catch(error){if(error instanceof AppError)throw error;throw new AppError('Could not reach the campus service. Check your connection and try again.')}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
async function list(table,filters,order,auth,signal,max=2000){
 if(!Object.hasOwn(recordFields,table))throw Error('Unsupported table');
 const rows=[];let offset=0;const pageSize=100;
 while(offset<max){
  const params=new URLSearchParams({select:recordFields[table],...filters,order,limit:String(Math.min(pageSize,max-offset)),offset:String(offset)});
  const page=await request('/rest/v1/'+table+'?'+params.toString(),{auth,signal});if(!Array.isArray(page))throw new AppError('Unexpected result from the campus service.');
  rows.push(...page);offset+=page.length;if(page.length<Math.min(pageSize,max-(offset-page.length)))return rows;
 }
 // One sentinel row avoids silently reporting truncated totals.
 const more=await request('/rest/v1/'+table+'?'+new URLSearchParams({select:recordFields[table],...filters,order,offset:String(offset),limit:'1'}).toString(),{auth,signal});
 if(!Array.isArray(more)||more.length)throw new AppError('There are too many matching records to display here safely. Ask your campus administrator.');
 return rows;
}
function showOptions(select,rows,value,name,empty,previous){
 select.replaceChildren();for(const row of rows)select.add(new Option(row[name],row[value]));
 if(!rows.length){const opt=new Option(empty,'');opt.disabled=true;select.add(opt)}
 if(rows.some(r=>r[value]===previous))select.value=previous;else select.selectedIndex=0;
 select.disabled=!rows.length;
}
function populateDept(previous=''){
 const campus=el('campus').value;const deps=access.departments.filter(d=>d.campus_id===campus);
 showOptions(el('department'),deps,'department_id','department_name','No departments assigned',previous);
 el('loadRecords').disabled=!deps.length;syncManagement();el('scope').textContent=deps.length?'Showing only departments made available by your institution.':'Your campus account has no department access yet.';
}
function cleanRows(rows,ids,label){return rows.filter(x=>x&&ids.every(id=>typeof x[id]==='string'&&UUID.test(x[id]))&&(!label||typeof x[label]==='string'))}
async function loadAccess(){
 if(!token)return; const life=epoch;const authorization=token;const signal=sessionAbort.signal;const previousCampus=el('campus').value,previousDepartment=el('department').value;const user='eq.'+userId;
 requestVersion++;active=null;el('recordArea').hidden=true;el('rosterBody').replaceChildren();el('reload').disabled=true;el('controls').hidden=true;el('management').hidden=true;
 setMessage('workspaceStatus','Loading campus access…');
 try{
  const [campuses,departments,campusMembers,departmentMembers]=await Promise.all([
   list('attendance_campuses',{},'campus_name.asc,campus_id.asc',authorization,signal,500),
   list('attendance_departments',{},'department_name.asc,campus_id.asc,department_id.asc',authorization,signal,2000),
   list('attendance_campus_memberships',{user_id:user,active:'eq.true'},'campus_id.asc',authorization,signal,500),
   list('attendance_department_memberships',{user_id:user,active:'eq.true'},'campus_id.asc,department_id.asc,role.asc',authorization,signal,2000)
  ]);
  if(life!==epoch)return;
  access={campuses:cleanRows(campuses,['campus_id'],'campus_name'),departments:cleanRows(departments,['campus_id','department_id'],'department_name'),campusMembers:cleanRows(campusMembers,['campus_id','user_id']).filter(r=>r.user_id===userId),departmentMembers:cleanRows(departmentMembers,['campus_id','department_id','user_id']).filter(r=>r.user_id===userId)};
  if(!access.campuses.length){setMessage('workspaceStatus','Sign-in succeeded, but this account has no active campus assignment. Contact your campus administrator.');return}
  showOptions(el('campus'),access.campuses,'campus_id','campus_name','No campus assigned',previousCampus);
  populateDept(el('campus').value===previousCampus?previousDepartment:'');el('controls').hidden=false;
  setMessage('workspaceStatus','');if(el('department').value)await readDay();
 }catch(error){if(life!==epoch)return;if(error.status===401)expire();else setMessage('workspaceStatus',error.message,true)}
 finally{if(life===epoch)el('reload').disabled=writes>0}
}
function clearDaily(){requestVersion++;active=null;el('recordArea').hidden=true;el('rosterBody').replaceChildren();el('search').value='';setMessage('markStatus','');setMessage('workspaceStatus','')}
function syncActions(){const busy=writes>0;el('reload').disabled=busy;el('campus').disabled=busy||!el('campus').value;el('department').disabled=busy||!el('department').value;el('date').disabled=busy;el('loadRecords').disabled=busy||!el('department').value;syncManagementFields()}
async function readDay({keepSearch=false,afterMessage=''}={}){
 if(!token)return;const signal=sessionAbort.signal,auth=token,life=epoch,version=++requestVersion;
 const campus=el('campus').value,department=el('department').value,date=el('date').value;
 if(!UUID.test(campus)||!UUID.test(department)||!validDate(date)||!access.departments.some(d=>d.campus_id===campus&&d.department_id===department)){setMessage('workspaceStatus','Choose an available department and a valid date.',true);return}
 active=null;el('recordArea').hidden=true;el('rosterBody').replaceChildren();if(!keepSearch)el('search').value='';setMessage('markStatus','');setMessage('workspaceStatus','Loading attendance…');
 const filters={campus_id:'eq.'+campus,department_id:'eq.'+department};
 try{
  const [roster,days,marks]=await Promise.all([
   list('attendance_students',filters,'student_id.asc',auth,signal),
   list('attendance_days',{...filters,attendance_date:'eq.'+date},'attendance_date.asc',auth,signal,100),
   list('attendance_marks',{...filters,attendance_date:'eq.'+date},'student_id.asc',auth,signal)
  ]);
  if(life!==epoch||version!==requestVersion)return;
  const roles=roleFor(campus,department,access);
  const scopeMatch=r=>r.campus_id===campus&&r.department_id===department;
  const students=cleanRows(roster,['campus_id','department_id','student_id'],'display_name').filter(scopeMatch).sort((a,b)=>a.display_name.localeCompare(b.display_name));
  const found=days.some(r=>scopeMatch(r)&&r.attendance_date===date);
  const filtered=cleanRows(marks,['campus_id','department_id','student_id']).filter(r=>scopeMatch(r)&&r.attendance_date===date);
  active={campus,department,date,students,found,roles,...dailyStats(students,filtered)};
  el('scope').textContent=roles.size?'Access for this department: '+[...roles].map(r=>({principal:'Principal',hod:'Head of department',teacher:'Teacher',student:'Student'})[r]).join(', ')+'.':'Attendance is limited to your assigned records.';
  setMessage('workspaceStatus','');showRoster();if(afterMessage)setMessage('markStatus',afterMessage);
 }catch(error){if(life!==epoch||version!==requestVersion)return;if(error.status===401)expire();else setMessage('workspaceStatus',error.message,true)}
}
function cell(row,name,strong=false){const c=document.createElement(strong?'th':'td');if(strong)c.scope='row';c.textContent=typeof name==='string'?name:'—';row.append(c);return c}
function showRoster(){
 if(!active)return;const current=active;const mayMark=current.found&&current.roles.has('teacher');const body=el('rosterBody'),needle=el('search').value.trim().toLocaleLowerCase();body.replaceChildren();
 el('actionColumn').hidden=!mayMark;el('searchWrap').hidden=current.students.length<2;
 for(const id of ['present','absent','total','unmarked'])el(id).textContent=String(current.counts[id]);
 el('rosterDetail').textContent=current.date+(current.found?(mayMark?' · Open for authorized teachers to update':' · Read-only view'):' · No attendance session is scheduled');
 el('caption').textContent='Attendance records for '+current.date;
 const filtered=current.students.filter(s=>[s.display_name,s.roll_no].some(v=>typeof v==='string'&&v.toLocaleLowerCase().includes(needle)));
 for(const student of filtered){
  const row=document.createElement('tr');cell(row,student.display_name,true);cell(row,student.roll_no);
  const state=current.verified.get(student.student_id);
  const status=document.createElement('span');status.className='status-chip'+(state?' '+state:'');status.textContent=state?markNames[state]:'Not marked';const container=cell(row,'');container.append(status);
  if(mayMark){const column=cell(row,'');if(student.active===true){
   const select=document.createElement('select'),form=document.createElement('form'),button=document.createElement('button');
   select.setAttribute('aria-label','New attendance mark for '+student.display_name);
   select.add(new Option('Select mark',''));select.add(new Option('Present','present'));select.add(new Option('Absent','absent'));select.value=state||'';select.required=true;
   button.type='submit';button.textContent='Save';button.setAttribute('aria-label','Save attendance for '+student.display_name);button.disabled=writes>0;select.disabled=writes>0;
   form.addEventListener('submit',event=>{event.preventDefault();void saveMark(current,student,select.value,button)});form.append(select,button);column.append(form);
  }else column.textContent='Inactive'}
  body.append(row);
 }
 const empty=el('emptyRoster');empty.hidden=filtered.length>0;empty.textContent=current.students.length?'No students match this search.':'No student records are available for your account here.';
 el('recordArea').hidden=false;
}
async function saveMark(snapshot,student,mark,button){
 if(!token||active!==snapshot||!snapshot.found||!snapshot.roles.has('teacher')||student.active!==true||!Object.hasOwn(markNames,mark)||writes)return;
 if(snapshot.verified.get(student.student_id)===mark){setMessage('markStatus','This mark is already saved.');return}
 const life=epoch,auth=token,signal=sessionAbort.signal;writes++;syncActions();button.disabled=true;
 setMessage('markStatus','Saving attendance…');
 try{
  await request('/rest/v1/rpc/attendance_set_mark',{method:'POST',auth,signal,body:{p_campus_id:snapshot.campus,p_department_id:snapshot.department,p_attendance_date:snapshot.date,p_student_id:student.student_id,p_mark:mark}});
  if(life!==epoch)return;
  await readDay({keepSearch:true,afterMessage:'Attendance saved.'});
 }catch(error){if(life!==epoch)return;if(error.status===401){expire();return}setMessage('markStatus','Could not confirm the update. Refresh the records before trying again. '+error.message,true)}
 finally{if(life===epoch){writes--;syncActions();if(active)showRoster()}}
}
async function signout(){
 const retiring=stopInMemory(),signedOutEpoch=epoch;setMessage('signinStatus','Signed out on this device.');el('email').focus();
 if(retiring)try{await request('/auth/v1/logout?scope=local',{method:'POST',auth:retiring})}catch{if(epoch===signedOutEpoch&&!token)setMessage('signinStatus','Signed out on this device. The server could not confirm session revocation; use caution on shared devices.')}
}
async function signin(event){
 event.preventDefault();if(!config||el('signin').disabled)return;
 const form=el('loginForm'),email=el('email').value.trim(),password=el('password').value;
 if(!email||!password)return;
 const life=++epoch,requestAbort=new AbortController();sessionAbort=requestAbort;form.reset();el('email').value=email;el('signin').disabled=true;setMessage('signinStatus','Signing in…');
 try{
  const auth=await request('/auth/v1/token?grant_type=password',{method:'POST',auth:'',signal:requestAbort.signal,signIn:true,body:{email,password}});
  if(life!==epoch)return;
  if(typeof auth?.access_token!=='string'||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth.access_token)||!Number.isFinite(auth.expires_in)||auth.expires_in<=0)throw new AppError('A valid login session could not be verified.');
  const verified=await request('/auth/v1/user',{auth:auth.access_token,signal:requestAbort.signal});
  if(life!==epoch)return;if(!UUID.test(verified?.id||''))throw new AppError('This account could not be verified.');
  token=auth.access_token;userId=verified.id;expiry=setTimeout(expire,Math.min(auth.expires_in,3600)*1000);
  el('login').hidden=true;el('dashboard').hidden=false;el('signout').hidden=false;el('dashboardTitle').focus();syncActions();await loadAccess();
 }catch(error){if(life!==epoch)return;stopInMemory();el('email').value=email;setMessage('signinStatus',error.message,true);el('password').focus()}
 finally{if(life===epoch&&!token)el('signin').disabled=!config}
}
async function initialize(){
 el('date').value=dateValue(new Date());
 try{
  const response=await fetch('./config.json',{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Unavailable');config=checkedConfig(await response.json());el('signin').disabled=false;
 }catch{
  el('configuration').hidden=false;el('configuration').textContent='Campus sign-in is not configured on this deployment. Ask your campus administrator to connect the attendance service.';el('email').disabled=true;el('password').disabled=true;
 }
}
el('loginForm').addEventListener('submit',signin);
el('signout').addEventListener('click',signout);
el('reload').addEventListener('click',loadAccess);
el('campus').addEventListener('change',()=>{clearDaily();clearManagement();populateDept();if(el('department').value)void readDay()});
el('department').addEventListener('change',()=>{clearDaily();clearManagement();syncManagement();if(el('department').value)void readDay()});
el('date').addEventListener('change',()=>{clearDaily();syncManagementFields();if(validDate(el('date').value)&&el('department').value)void readDay()});
el('recordForm').addEventListener('submit',event=>{event.preventDefault();void readDay()});
el('search').addEventListener('input',showRoster);
el('manageAction').addEventListener('change',()=>{clearManagement();syncManagementFields()});
el('manageForm').addEventListener('submit',submitManagement);
window.addEventListener('pagehide',()=>{if(token||sessionAbort)stopInMemory()});
void initialize();

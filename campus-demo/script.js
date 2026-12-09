'use strict';
const SAMPLE_PASSWORD='sample-campus';
const DEPTS=['Computing','Science'];
const ROLE_LABEL={principal:'Principal',hod:'Head of Department',teacher:'Teacher',student:'Student'};
const initial=()=>({accounts:[
 {user:'sample-principal',name:'Jordan Example',role:'principal',dept:''},
 {user:'sample-hod',name:'Sam Example',role:'hod',dept:'Computing'},
 {user:'sample-teacher',name:'Robin Example',role:'teacher',dept:'Computing'},
 {user:'sample-student',name:'Taylor Example',role:'student',dept:'Computing'},
 {user:'sample-science',name:'Casey Example',role:'student',dept:'Science'}
],marks:{'sample-student':'present','sample-science':'absent'}});
function cleanName(x){const v=String(x??'').trim();return v.length&&v.length<=48&&!/[<>\x00-\x1f]/.test(v)?v:''}
function authenticate(data,user,password){return password===SAMPLE_PASSWORD?data.accounts.find(a=>a.user===user)||null:null}
function visibleStudents(data,actor){return actor?data.accounts.filter(a=>a.role==='student'&&(actor.role==='principal'||(actor.role==='student'?actor.user===a.user:a.dept===actor.dept))):[]}
function createAccount(data,actor,{user,name,role,dept}){if(actor?.role!=='principal')throw Error('Only the sample Principal can create accounts.');user=String(user).trim().toLowerCase();name=cleanName(name);if(!/^sample-[a-z0-9-]{2,25}$/.test(user)||!name||!['hod','teacher','student'].includes(role)||!DEPTS.includes(dept))throw Error('Use a sample username, fictional display name, listed role and department.');if(data.accounts.some(a=>a.user===user))throw Error('That sample username is already taken.');data.accounts.push({user,name,role,dept});return user}
function markStudent(data,actor,user,mark){if(actor?.role!=='teacher'||!visibleStudents(data,actor).some(a=>a.user===user)||!['present','absent'].includes(mark))throw Error('Only a sample teacher can mark their department roster.');data.marks[user]=mark}
if(typeof module!=='undefined')module.exports={initial,authenticate,cleanName,visibleStudents,createAccount,markStudent};
if(typeof document!=='undefined'){
const data=initial();let actor=null;const $=id=>document.getElementById(id);const msg=s=>{$('status').textContent=s};const option=(label,value)=>new Option(label,value);
function draw(){ $('login').hidden=!!actor;$('workspace').hidden=!actor;$('username').replaceChildren(...data.accounts.map(a=>option(a.user+' · '+ROLE_LABEL[a.role],a.user)));if(!actor)return;$('greeting').textContent=actor.name;$('scope').textContent=ROLE_LABEL[actor.role]+' · '+(actor.dept||'All fictional departments');$('display').value=actor.name;$('provision').hidden=actor.role!=='principal';$('flow').textContent={principal:'Review both departments or add a fictional role account.',hod:'Review attendance in your assigned department.',teacher:'Mark present or absent for students in your department.',student:'Only your own sample attendance is shown.'}[actor.role];const list=$('roster');list.replaceChildren();for(const row of visibleStudents(data,actor)){const li=document.createElement('li');const label=document.createElement('span');const mark=data.marks[row.user];label.textContent=row.name+' · '+row.dept+' · '+({present:'✓ Present',absent:'✕ Absent'}[mark]||'Not marked');if(mark)label.className=mark;li.append(label);if(actor.role==='teacher'){const sel=document.createElement('select');sel.setAttribute('aria-label','Mark '+row.name);sel.add(option('Not marked',''));sel.add(option('Present','present'));sel.add(option('Absent','absent'));sel.value=mark||'';sel.addEventListener('change',()=>{try{markStudent(data,actor,row.user,sel.value);draw();msg('Sample attendance saved.')}catch(e){sel.value=data.marks[row.user]||'';msg(e.message)}});li.append(sel)}list.append(li)}if(!list.children.length){const li=document.createElement('li');li.textContent='No fictional students in this department.';list.append(li)}}
$('loginForm').addEventListener('submit',e=>{e.preventDefault();actor=authenticate(data,$('username').value,$('password').value);$('password').value='';draw();msg(actor?'Opened fictional workspace.':'Use the public sample password shown above.')});
$('logout').addEventListener('click',()=>{actor=null;draw();msg('Signed out. Sample edits remain until you reload this page.')});
$('profile').addEventListener('submit',e=>{e.preventDefault();const name=cleanName($('display').value);if(!actor||!name){msg('Enter a valid fictional display name.');return}actor.name=name;draw();msg('Sample display name updated.')});
$('provision').addEventListener('submit',e=>{e.preventDefault();try{const user=createAccount(data,actor,{user:$('newUser').value,name:$('newName').value,role:$('newRole').value,dept:$('newDept').value});$('provision').reset();draw();msg('Created '+user+'. Sign out to try that fictional role.')}catch(error){msg(error.message)}});
draw();
}

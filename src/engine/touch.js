// Touch input: each stick owns a separate pointer, so both thumbs work simultaneously.
const $ = (id) => document.getElementById(id);

export const touchInput={move:{x:0,y:0},look:{x:0,y:0}};
const touchResets=[];
function attachJoystick(id,state){
 const el=$(id),knob=el.querySelector('.joy-knob');let pointer=null;
 function reset(){const old=pointer;pointer=null;state.x=state.y=0;knob.style.transform='translate(0px,0px)';if(old!==null&&el.hasPointerCapture(old))el.releasePointerCapture(old);}
 function position(e){const rect=el.getBoundingClientRect(),radius=rect.width*.31;if(radius<=0)return;let dx=(e.clientX-rect.left-rect.width/2)/radius,dy=(e.clientY-rect.top-rect.height/2)/radius;const magnitude=Math.hypot(dx,dy);if(magnitude>1){dx/=magnitude;dy/=magnitude;}knob.style.transform=`translate(${dx*radius}px,${dy*radius}px)`;const m=Math.hypot(dx,dy),gain=m>.12?(m-.12)/(.88*m):0;state.x=dx*gain;state.y=dy*gain;}
 el.addEventListener('pointerdown',e=>{if(pointer!==null||(e.pointerType==='mouse'&&e.button!==0))return;e.preventDefault();e.stopPropagation();pointer=e.pointerId;el.setPointerCapture(pointer);position(e);});
 el.addEventListener('pointermove',e=>{if(e.pointerId!==pointer)return;e.preventDefault();position(e);});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,e=>{if(e.pointerId===pointer)reset();});
 touchResets.push(reset);
}
export function resetTouch(){touchResets.forEach(fn=>fn());}
attachJoystick('moveJoy',touchInput.move);attachJoystick('lookJoy',touchInput.look);
function enableTouch(on){resetTouch();document.body.classList.toggle('touch-mode',on);$('touchToggle').textContent=on?'Ocultar joysticks':'Joysticks';$('touchToggle').setAttribute('aria-pressed',String(on));}
enableTouch(matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0);
$('touchToggle').onclick=()=>enableTouch(!document.body.classList.contains('touch-mode'));
$('mobileSettings').onclick=()=>{let open=document.body.classList.toggle('settings-open');$('mobileSettings').setAttribute('aria-expanded',String(open));$('mobileSettings').textContent=open?'Cerrar ajustes':'Ajustes';};
export function touchLabels(aerial){resetTouch();$('moveLabel').textContent=aerial?'ZOOM / GIRAR':'MOVER';$('lookLabel').textContent=aerial?'GIRAR / ZOOM':'MIRAR';}
window.addEventListener('blur',resetTouch);document.addEventListener('visibilitychange',()=>{if(document.hidden)resetTouch();});window.addEventListener('orientationchange',resetTouch);

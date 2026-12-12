/* Keep a single, accessible export notice beside the action that generated it. */
const targetFor=Object.freeze({
  'decision-current':'decision-file-feedback','current-pack':'draft-file-feedback',
  'decision-pair':'decision-file-feedback',pair:'draft-file-feedback',
  'decision-deck':'decision-file-feedback',deck:'draft-file-feedback',md:'draft-file-feedback',json:'input-file-feedback',
  'final-pack':'formal-file-feedback','final-deck':'formal-file-feedback','final-md':'formal-file-feedback',
  'choose-template':'template-feedback','reset-template':'template-feedback','template-file':'template-feedback'
});
function placeExportNotice(event){
  const id=event.target.closest('button,input')?.id,slot=id&&document.getElementById(targetFor[id]);
  const notice=document.getElementById('export-status');
  if(slot&&notice&&notice.parentElement!==slot)slot.append(notice);
}
document.addEventListener('click',placeExportNotice,true);
document.addEventListener('change',placeExportNotice,true);
const examples=document.getElementById('example-files');
document.addEventListener('click',event=>{
  if(!examples?.open)return;
  const cmd=event.target.closest('button')?.id;
  if(cmd==='base'||cmd==='down'){examples.open=false;examples.querySelector('summary').focus({preventScroll:true});}
  else if(!examples.contains(event.target))examples.open=false;
});
examples?.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&examples.open){event.preventDefault();examples.open=false;examples.querySelector('summary').focus();}
});
// A completed action has already been announced in its own view. Persistent
// issues and unresolved research conditions keep their separate notices.
window.addEventListener('app:navigate',event=>{
  if(!event.detail?.from||!event.detail.changed)return;
  const notice=document.getElementById('notice');
  if(notice&&!notice.classList.contains('error'))notice.textContent='';
});

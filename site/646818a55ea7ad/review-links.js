import {navigateTo} from './navigation.js';
export function reviewIssueRow(item){
 const li=document.createElement('li'),text=document.createElement('span');
 text.textContent=item.label+'。'+item.detail;li.append(text);
 if(item.reviewKey){
  const b=document.createElement('button');b.type='button';b.className='textbtn review-issue-go';
  b.textContent='处理此项';b.setAttribute('aria-label','处理此项：'+item.label);b.dataset.reviewTarget=item.reviewKey;
  b.addEventListener('click',()=>{navigateTo('review');window.dispatchEvent(new CustomEvent('suv:open-review-target',{detail:{key:item.reviewKey}}));});
  li.append(' ',b);
 }
 return li;
}

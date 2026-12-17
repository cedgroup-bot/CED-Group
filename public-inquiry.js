// Sends project inquiries to the dedicated CED Group Supabase Edge Function.
// Browser code contains only public keys. Turnstile secret stays server-side.
(()=>{
 const form=document.getElementById('project-brief');
 const feedback=document.getElementById('brief-feedback');
 const submit=form?.querySelector('button[type="submit"]');
 const config=window.CED_PUBLIC_CONFIG||{};
 if(!form||!feedback||!submit)return;
 let token='',widgetId=null,turnstileReady=false;
 const setStatus=(message,isError=false)=>{feedback.textContent=message;feedback.setAttribute('data-state',isError?'error':'info');};
 const validUrl=typeof config.SUPABASE_URL==='string'&&/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(config.SUPABASE_URL.replace(/\/$/,''));
 const validKey=typeof config.SUPABASE_ANON_KEY==='string'&&config.SUPABASE_ANON_KEY.length>20;
 const validSiteKey=typeof config.TURNSTILE_SITE_KEY==='string'&&config.TURNSTILE_SITE_KEY.length>10;
 if(!validUrl||!validKey||!validSiteKey){setStatus('Online inquiry submission is not configured yet. You can still prepare, copy or download your brief; nothing has been sent.',true);return;}
 const resetToken=()=>{token='';};
 window.onCedTurnstileLoad=()=>{
   if(!window.turnstile)return;
   try{
     widgetId=window.turnstile.render('#turnstile-widget',{
       sitekey:config.TURNSTILE_SITE_KEY,
       action:'ced_group_inquiry',
       callback:value=>{token=value;setStatus('Security check complete. Your inquiry is ready to send.');},
       'expired-callback':()=>{resetToken();setStatus('Security check expired. Please complete it again.',true);},
       'error-callback':()=>{resetToken();setStatus('Security verification could not load. Refresh the check and try again.',true);}
     });
     turnstileReady=true;
   }catch(error){setStatus('Security verification could not be initialized. Please try again later.',true);}
 };
 const script=document.createElement('script');
 script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onCedTurnstileLoad&render=explicit';
 script.async=true;script.defer=true;
 script.onerror=()=>setStatus('Security verification could not load. Check your connection and try again.',true);
 document.head.appendChild(script);
 form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(!form.reportValidity())return;
   const data=new FormData(form);
   const inquiry={name:String(data.get('name')||'').trim(),email:String(data.get('email')||'').trim(),service:String(data.get('service')||'').trim(),goal:String(data.get('goal')||'').trim()};
   if(inquiry.name.length<2||inquiry.name.length>120||inquiry.email.length>254||inquiry.service.length>120||inquiry.goal.length<10||inquiry.goal.length>5000){setStatus('Please check the form. Your name, email and project goal must be valid.',true);return;}
   if(!turnstileReady||!token){setStatus('Please complete the Cloudflare security check before sending.',true);return;}
   submit.disabled=true;submit.setAttribute('aria-busy','true');setStatus('Sending your inquiry securely…');
   try{
     const base=config.SUPABASE_URL.replace(/\/$/,'');
     const response=await fetch(base+'/functions/v1/submit-inquiry',{
       method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify({...inquiry,turnstileToken:token}),
       mode:'cors',credentials:'omit'
     });
     const result=await response.json().catch(()=>({}));
     if(!response.ok)throw new Error(typeof result.error==='string'?result.error:'Your inquiry could not be submitted. Please try again.');
     if(result.ok!==true)throw new Error('The server did not confirm receipt. Please try again.');
     form.reset();resetToken();
     if(widgetId!==null&&window.turnstile)window.turnstile.reset(widgetId);
     setStatus('Thank you. Your inquiry has been received by CED Group.');
   }catch(error){
     resetToken();
     if(widgetId!==null&&window.turnstile)window.turnstile.reset(widgetId);
     setStatus(error instanceof Error?error.message:'Network error. Your inquiry was not confirmed as received. Please try again.',true);
   }finally{
     submit.disabled=false;submit.removeAttribute('aria-busy');
   }
 });
})();

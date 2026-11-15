import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
Deno.serve(async req => {
 const headers={...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'};
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='GET')return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers});
 const hospitalId=new URL(req.url).searchParams.get('hospital_id');
 if(!hospitalId||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(hospitalId))return new Response(JSON.stringify({error:'Valid hospital_id required'}),{status:400,headers});
 try {
  const client=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false}});
  const {data: hospital,error: hospitalError}=await client.from('hospitals').select('id,is_active').eq('id',hospitalId).maybeSingle();
  if(hospitalError)throw hospitalError;
  if(!hospital?.is_active)return new Response(JSON.stringify({error:'Published hospital profile not found'}),{status:404,headers});
  const {data,error}=await client.from('hospital_profiles').select('published_snapshot,published_version,last_published_at').eq('hospital_id',hospitalId).eq('published',true).maybeSingle();
  if(error)throw error;
  if(!data?.published_snapshot)return new Response(JSON.stringify({error:'Published hospital profile not found'}),{status:404,headers});
  const snapshot=data.published_snapshot;
  let logoUrl: string | null = null;
  if (typeof snapshot.logoPath === 'string' && snapshot.logoPath.startsWith(`${hospitalId}/`)) {
   const { data: logo, error: logoError } = await client.storage.from('hospital-assets').createSignedUrl(snapshot.logoPath, 300);
   if (logoError || !logo?.signedUrl) throw new Error('Published logo unavailable');
   logoUrl = logo.signedUrl;
  }
  const gallery=await Promise.all((Array.isArray(snapshot.gallery)?snapshot.gallery:[]).map(async(image:any)=>{
   if(typeof image.path!=='string'||!image.path.startsWith(`${hospitalId}/gallery/`))throw new Error('Invalid published media');
   const {data: signed,error}=await client.storage.from('hospital-assets').createSignedUrl(image.path,300);
   if(error||!signed?.signedUrl)throw new Error('Published media unavailable');
   return {id:image.id,category:image.category,caption:image.caption,description:image.description,url:signed.signedUrl};
  }));
  const ids=Array.isArray(snapshot.doctorIds)?snapshot.doctorIds.filter((id:any)=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)):[];
  let doctors:any[]=[];
  if(ids.length){const result=await client.from('staff_members').select('id,name,specialization,qualification,department,consultation_fee').eq('hospital_id',hospitalId).eq('role','Doctor').eq('status','Active').in('id',ids);if(result.error)throw result.error;doctors=(result.data||[]).map(d=>({id:d.id,name:d.name,speciality:d.specialization,qualification:d.qualification,department:d.department,consultationFee:d.consultation_fee,availability:'Check current booking slots'}));}
  // Field allowlist, never forward the stored record wholesale.
  return new Response(JSON.stringify({hospitalId,name:snapshot.name,logoUrl,tagline:snapshot.tagline,description:snapshot.description,hospitalType:snapshot.hospitalType,languages:snapshot.languages,openingHours:snapshot.openingHours,holidayClosures:snapshot.holidayClosures,emergencyAvailable:snapshot.emergencyAvailable,contact:snapshot.contact,facilities:snapshot.facilities,departments:snapshot.departments,insurance:snapshot.insurance,insuranceDisclaimer:snapshot.insuranceDisclaimer,cancellationPolicy:snapshot.cancellationPolicy,reschedulingPolicy:snapshot.reschedulingPolicy,supportInformation:snapshot.supportInformation,confirmationInformation:snapshot.confirmationInformation,gallery,coverImage:gallery.find((image:any)=>image.id===snapshot.coverId)||null,doctors,bookingAvailability:snapshot.bookingAvailability,version:data.published_version,lastPublishedAt:data.last_published_at,mediaExpiresIn:300}),{headers});
 }catch{return new Response(JSON.stringify({error:'Published profile could not be loaded'}),{status:503,headers});}
});

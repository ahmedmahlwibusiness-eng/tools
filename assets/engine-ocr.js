/* ============================================================
   engine-ocr.js — تحسين الصور قبل القراءة (رمادي، تمديد التباين، عتبة تكيفية، تقويم الميل)
   الدوال الأولى نقية (تعمل على مصفوفات بكسل) كي يمكن اختبارها خارج المتصفح.
   ============================================================ */
(function(g){'use strict';
var OC={};
/* Validate image batches before decoding them in the browser. */
OC.validateBatch=function(files,limits){
  limits=limits||{};
  var maxFiles=Math.max(0,Number(limits.maxFiles)==null?20:Number(limits.maxFiles));
  var maxBytes=Math.max(1,Number(limits.maxBytes)||20*1024*1024);
  var accepted=[],rejected=[];
  Array.prototype.slice.call(files||[]).forEach(function(file){
    var name=String(file&&file.name||"صورة");
    if(!file||!/^image\\//i.test(String(file.type||""))){rejected.push(name+" (صيغة صورة غير مدعومة)");return}
    if(Number(file.size)>maxBytes){rejected.push(name+" (أكبر من "+Math.round(maxBytes/1024/1024)+" MB)");return}
    if(accepted.length>=maxFiles){rejected.push(name+" (تجاوز الحد الأقصى للصور)");return}
    accepted.push(file);
  });
  return{accepted:accepted,rejected:rejected};
};
OC.toGray=function(d){var n=d.length>>2,o=new Uint8Array(n),i,j;for(i=0,j=0;i<n;i++,j+=4)o[i]=(d[j]*299+d[j+1]*587+d[j+2]*114)/1000|0;return o};
/* تمديد التباين بين المئين 1 و99 (يقاوم البقع والنقاط الشاذة) */
OC.stretch=function(gr){
  var h=new Uint32Array(256),n=gr.length,i,lo=0,hi=255,acc=0;
  for(i=0;i<n;i++)h[gr[i]]++;
  for(i=0;i<256;i++){acc+=h[i];if(acc>=n*0.01){lo=i;break}}
  acc=0;for(i=255;i>=0;i--){acc+=h[i];if(acc>=n*0.01){hi=i;break}}
  if(hi-lo<20)return gr;
  var r=255/(hi-lo);for(i=0;i<n;i++){var v=(gr[i]-lo)*r;gr[i]=v<0?0:v>255?255:v}
  return gr};
/* عتبة تكيفية (Bradley): تعالج الإضاءة غير المتساوية وظلال الهاتف */
OC.adaptive=function(gr,w,h,t){
  t=t==null?0.13:t;var s=Math.max(15,(w>>4)|1),half=s>>1,W=w+1,I=w*h>16000000?new Float64Array(W*(h+1)):new Uint32Array(W*(h+1)),x,y,o=new Uint8Array(w*h);
  for(y=0;y<h;y++){var row=0;for(x=0;x<w;x++){row+=gr[y*w+x];I[(y+1)*W+x+1]=I[y*W+x+1]+row}}
  for(y=0;y<h;y++){var y0=Math.max(0,y-half),y1=Math.min(h-1,y+half);
    for(x=0;x<w;x++){var x0=Math.max(0,x-half),x1=Math.min(w-1,x+half),cnt=(x1-x0+1)*(y1-y0+1),
      sum=I[(y1+1)*W+x1+1]-I[y0*W+x1+1]-I[(y1+1)*W+x0]+I[y0*W+x0];
      o[y*w+x]=gr[y*w+x]*cnt<=sum*(1-t)?0:255}}
  return o};
/* تقدير ميل الأسطر بالدرجات: الزاوية التي يصبح عندها إسقاط النقاط الداكنة على المحور الرأسي أحدّ ما يمكن.
   القيمة الموجبة = النص مائل باتجاه عقارب الساعة (يلزم تدويره عكسها) */
OC.skew=function(gr,w,h){
  var step=Math.max(1,Math.round(Math.max(w,h)/800)),pts=[],sm=0,sn=0,x,y;
  for(y=0;y<h;y+=step)for(x=0;x<w;x+=step){sm+=gr[y*w+x];sn++}
  var thr=sm/sn*0.72;
  for(y=0;y<h;y+=step)for(x=0;x<w;x+=step)if(gr[y*w+x]<thr)pts.push(x/step,y/step);
  var np=pts.length>>1;if(np<200)return 0;
  if(np>30000){var k=Math.ceil(np/30000),q=[];for(var i=0;i<np;i+=k)q.push(pts[2*i],pts[2*i+1]);pts=q;np=pts.length>>1}
  var ww=w/step,hh=h/step,H=Math.ceil(hh+ww)+4;
  function score(deg){
    var a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),b=new Float32Array(H),i,sc=0;
    for(i=0;i<np;i++){var yy=pts[2*i+1]*c-pts[2*i]*s+ww*Math.abs(s)+1;b[yy|0]++}
    for(i=1;i<H;i++){var d=b[i]-b[i-1];sc+=d*d}
    return sc}
  var best=0,bs=-1,d;
  for(d=-15;d<=15;d+=1){var v=score(d);if(v>bs){bs=v;best=d}}
  var c0=best;for(d=c0-1;d<=c0+1;d+=0.1){var v2=score(d);if(v2>bs){bs=v2;best=d}}
  return Math.round(best*10)/10};

/* ---------- دوال تعتمد على المتصفح (Canvas) ---------- */
OC.fit=function(w,h,o){
  o=o||{};var minS=o.min||1500,maxS=o.max||4200,maxPx=o.maxPx||8e6,s=1,mn=Math.min(w,h);
  if(mn*s<minS&&o.up!==false)s=Math.min(3,minS/mn);
  if(Math.max(w,h)*s>maxS)s=maxS/Math.max(w,h);
  if(w*h*s*s>maxPx)s=Math.sqrt(maxPx/(w*h));
  return s};
/* يرسم الصورة على Canvas بتدوير يدوي (0/90/180/270) وتكبير مناسب */
OC.load=function(img,o){
  o=o||{};var w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,rot=((+o.rot||0)%360+360)%360,sw=rot%180?h:w,sh=rot%180?w:h,s=OC.fit(sw,sh,o);
  var cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(sw*s));cv.height=Math.max(1,Math.round(sh*s));
  var cx=cv.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);
  cx.save();cx.translate(cv.width/2,cv.height/2);cx.rotate(rot*Math.PI/180);cx.scale(s,s);cx.drawImage(img,-w/2,-h/2);cx.restore();
  return cv};
OC.rotate=function(cv,deg){
  var a=deg*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),w=cv.width,h=cv.height,nw=Math.round(w*c+h*s),nh=Math.round(w*s+h*c);
  var o=document.createElement('canvas');o.width=nw;o.height=nh;var cx=o.getContext('2d',{willReadFrequently:true});
  cx.fillStyle='#fff';cx.fillRect(0,0,nw,nh);cx.translate(nw/2,nh/2);cx.rotate(a);cx.drawImage(cv,-w/2,-h/2);return o};
OC.deskew=function(cv){
  var cx=cv.getContext('2d',{willReadFrequently:true}),d=cx.getImageData(0,0,cv.width,cv.height),gr=OC.toGray(d.data),ang=OC.skew(gr,cv.width,cv.height);
  if(Math.abs(ang)<0.4)return{cv:cv,angle:0};
  return{cv:OC.rotate(cv,-ang),angle:ang}};
/* mode: 'gray' (رمادي مع تمديد التباين) أو 'bin' (أبيض وأسود تكيفي) */
OC.enhance=function(cv,mode){
  var w=cv.width,h=cv.height,cx=cv.getContext('2d',{willReadFrequently:true}),d=cx.getImageData(0,0,w,h),gr=OC.stretch(OC.toGray(d.data));
  if(mode==='bin')gr=OC.adaptive(gr,w,h);
  var o=document.createElement('canvas');o.width=w;o.height=h;var ox=o.getContext('2d'),od=ox.createImageData(w,h),a=od.data;
  for(var i=0,j=0;i<gr.length;i++,j+=4){a[j]=a[j+1]=a[j+2]=gr[i];a[j+3]=255}
  ox.putImageData(od,0,0);return o};
/* صورة مصغّرة كـ JPEG (base64) لإرسالها إلى نموذج الذكاء الاصطناعي */
OC.jpeg=function(cv,maxSide,q){
  maxSide=maxSide||2400;var s=Math.min(1,maxSide/Math.max(cv.width,cv.height)),o=cv;
  if(s<1){o=document.createElement('canvas');o.width=Math.round(cv.width*s);o.height=Math.round(cv.height*s);var x=o.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.drawImage(cv,0,0,o.width,o.height)}
  return{mime:'image/jpeg',b64:o.toDataURL('image/jpeg',q||0.9).split(',')[1]}};
g.OC=OC;
if(typeof module!=='undefined'&&module.exports)module.exports=OC;
})(typeof window!=='undefined'?window:globalThis);
